// Checks the webhook numbers sent to Sentry (lib/webhook-delivery.ts, lib/webhook-health.ts): one
// webhook.attempt per real send, with its outcome, event and response class, plus its duration;
// webhook.not_sent with a reason for events given up on without sending; the backlog gauge; and
// endpoint warnings. Sentry is replaced by a recorder, and the store is a stand-in on localhost, so
// nothing leaves this machine. Runs against an in-memory PGlite, never .data or a real database.
// Run: bun test tests/webhook-metrics.test.ts
import { mock, test, beforeEach, afterAll } from "bun:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { eq } from "drizzle-orm";
import * as schema from "../src/lib/db/schema.ts";
import { memoryDb } from "./memory-db.ts";

// No real Sentry: bun loads .env.local, which may hold a DSN.
delete process.env.NEXT_PUBLIC_SENTRY_DSN;

type Metric = { kind: string; name: string; value: number; attributes?: Record<string, unknown> };
const recorded: Metric[] = [];
const record = (kind: string) => (name: string, value: number, opts?: { attributes?: Record<string, unknown> }) =>
  recorded.push({ kind, name, value, attributes: opts?.attributes });
mock.module("@sentry/nextjs", () => ({
  captureMessage: () => {},
  captureException: () => {},
  metrics: { count: record("count"), distribution: record("distribution"), gauge: record("gauge") },
}));
const webhookMetrics = () => recorded.filter((m) => m.name.startsWith("webhook."));
beforeEach(() => void (recorded.length = 0));

memoryDb();

// A stand-in store: answers with whatever status the test sets.
let storeStatus = 200;
const store = createServer((req, res) => {
  req.resume();
  req.on("end", () => {
    res.writeHead(storeStatus);
    res.end("ok");
  });
});
await new Promise<void>((r) => store.listen(0, "127.0.0.1", r));
afterAll(() => void store.close());
const storeUrl = `http://127.0.0.1:${(store.address() as AddressInfo).port}/hook`;

const { getDb } = await import("../src/lib/db/index.ts");
const { saveEndpoint } = await import("../src/lib/webhooks.ts");
const { deliver, reportBacklog } = await import("../src/lib/webhook-delivery.ts");
const { checkEndpointHealth } = await import("../src/lib/webhook-health.ts");
const { MAX_ATTEMPTS } = await import("../src/lib/webhook-policy.ts");

const db = await getDb();
const merchant = "NQ00 TEST 0000 0000 0000 0000 0000 0000 0000";
await db.insert(schema.merchants).values({ address: merchant, name: "Test shop" });
const { endpoint } = await saveEndpoint(merchant, { url: storeUrl });
await db
  .insert(schema.invoices)
  .values({
    id: "inv1",
    number: "NMN-1",
    merchantAddress: merchant,
    merchantName: "Test shop",
    clientName: "Shopper",
    items: [{ description: "Mug", quantity: 1, unitPrice: 10 }],
    currency: "USD",
    total: "10.00",
    source: "board",
    integrationId: endpoint.id,
    status: "paid",
  });

let n = 0;
async function event(v: Partial<typeof schema.webhookEvents.$inferInsert> = {}) {
  const [row] = await db
    .insert(schema.webhookEvents)
    // Its own tx hash: the table allows one event per (type, invoice, transaction).
    .values({ id: `evt_test${++n}`, merchantAddress: merchant, type: "invoice.paid", invoiceId: "inv1", txHash: `tx${n}`, ...v })
    .returning();
  return row;
}

test("a delivered webhook counts one delivered attempt with its response class and duration", async () => {
  storeStatus = 200;
  assert.equal(await deliver(await event()), "delivered");
  const [attempt, duration] = webhookMetrics();
  assert.deepEqual(attempt, {
    kind: "count",
    name: "webhook.attempt",
    value: 1,
    attributes: { outcome: "delivered", event: "invoice.paid", response: "2xx" },
  });
  assert.equal(duration.kind, "distribution");
  assert.equal(duration.name, "webhook.duration");
  assert.deepEqual(duration.attributes, { event: "invoice.paid", response: "2xx" });
  assert.ok(duration.value >= 0);
});

test("a store error counts a retry, and the last allowed attempt counts as failed", async () => {
  storeStatus = 500;
  assert.equal(await deliver(await event()), "retry");
  assert.equal(await deliver(await event({ attempts: MAX_ATTEMPTS - 1 })), "failed");
  const attempts = webhookMetrics().filter((m) => m.name === "webhook.attempt");
  assert.deepEqual(
    attempts.map((m) => m.attributes),
    [
      { outcome: "retry", event: "invoice.paid", response: "5xx" },
      { outcome: "failed", event: "invoice.paid", response: "5xx" },
    ],
  );
});

test("an event given up on without sending counts as not sent, with the reason, and no attempt", async () => {
  const other = "NQ11 NOPE 0000 0000 0000 0000 0000 0000 0000";
  await db.insert(schema.merchants).values({ address: other });
  assert.equal(await deliver(await event({ merchantAddress: other })), "failed");
  assert.deepEqual(webhookMetrics(), [
    { kind: "count", name: "webhook.not_sent", value: 1, attributes: { event: "invoice.paid", reason: "no_endpoint" } },
  ]);
});

test("the backlog counts events overdue by over a minute, at most once a minute", async () => {
  await db.delete(schema.webhookEvents);
  const now = Date.now();
  await event({ nextAttemptAt: new Date(now - 5 * 60_000) }); // overdue
  await event({ nextAttemptAt: new Date(now - 10_000) }); // just due: not backlog yet
  await event({ nextAttemptAt: new Date(now - 5 * 60_000), status: "delivered" }); // done
  assert.equal(await reportBacklog(now), 1);
  assert.deepEqual(webhookMetrics(), [{ kind: "gauge", name: "webhook.backlog", value: 1, attributes: undefined }]);
  assert.equal(await reportBacklog(now + 30_000), null); // too soon: no query, no gauge
  assert.equal(webhookMetrics().length, 1);
});

test("warning a failing endpoint is counted", async () => {
  await db
    .update(schema.webhookEndpoints)
    .set({ failingSince: new Date(Date.now() - 25 * 3_600_000), consecutiveFailures: 10, warnedAt: null })
    .where(eq(schema.webhookEndpoints.id, endpoint.id));
  const { warned } = await checkEndpointHealth();
  assert.equal(warned, 1);
  assert.deepEqual(
    webhookMetrics().map((m) => [m.name, m.attributes]),
    [["webhook.endpoint", { action: "warned" }]],
  );
});
