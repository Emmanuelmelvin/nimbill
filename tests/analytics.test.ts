// Checks the server-side PostHog events (src/lib/analytics.ts and where they're sent): what every
// event carries, that no personal data goes out, and that the events from real code paths fire
// once each: sign-up, invoice created (and not for the sample invoice), invoice paid with its dollar
// value, and a withdrawal reaching a final state only from the update that won.
// PostHog is replaced by a recorder, so nothing is sent. Runs against an in-memory PGlite.
// Run: bun test tests/analytics.test.ts
import { test, beforeEach } from "bun:test";
import assert from "node:assert/strict";
import * as schema from "../src/lib/db/schema.ts";
import { memoryDb } from "./memory-db.ts";

memoryDb();

type Captured = { distinctId: string; event: string; properties: Record<string, unknown> };
const events: Captured[] = [];
let failCapture = false;
const recorder = {
  capture: (m: Captured) => {
    if (failCapture) throw new Error("PostHog is down");
    events.push(m);
  },
  flush: async () => {},
  shutdown: async () => {},
};
beforeEach(() => {
  events.length = 0;
  failCapture = false;
});

const analytics = await import("../src/lib/analytics.ts");
analytics.setAnalyticsClientForTests(recorder as unknown as Parameters<typeof analytics.setAnalyticsClientForTests>[0]);
const { countPaid, createInvoice, ensureMerchant } = await import("../src/lib/invoices.ts");
const { setStatus } = await import("../src/lib/withdraw/service.ts");
const { getDb } = await import("../src/lib/db/index.ts");
const db = await getDb();

const merchant = "NQ00 TEST 0000 0000 0000 0000 0000 0000 0000";
const named = (name: string) => events.filter((e) => e.event === name);

test("every event carries its environment and source, and drops undefined properties", () => {
  analytics.track("product_deleted", merchant, { kept: 1, dropped: undefined });
  assert.deepEqual(events, [
    { distinctId: merchant, event: "product_deleted", properties: { environment: "test", source: "app", kept: 1 } },
  ]);
});

test("the worker's own event creates no person in PostHog", () => {
  analytics.track("worker_started", "nimbill-worker");
  assert.equal(events[0].properties.$process_person_profile, false);
});

test("a PostHog failure never breaks the caller", () => {
  failCapture = true;
  assert.doesNotThrow(() => analytics.track("client_saved", merchant));
});

test("a new merchant is a sign-up once, not on every visit", async () => {
  // Its own address: tests run in random order, and the invoice tests create `merchant`.
  const newcomer = "NQ22 NEWC 0000 0000 0000 0000 0000 0000 0000";
  await ensureMerchant(newcomer);
  await ensureMerchant(newcomer);
  assert.deepEqual(
    named("merchant_signed_up").map((e) => e.distinctId),
    [newcomer],
  );
});

test("creating an invoice sends invoice_created with its kind and no personal data; the sample invoice sends nothing", async () => {
  await createInvoice({
    merchantAddress: merchant,
    merchantName: "Test shop",
    clientName: "Ada Lovelace",
    clientEmail: "ada@example.com",
    items: [
      { description: "Consulting", quantity: 2, unitPrice: 50 },
      { description: "Travel", quantity: 1, unitPrice: 20 },
    ],
    currency: "EUR",
    note: "Thanks!",
    dueDate: "2026-12-31",
  });
  await createInvoice({
    merchantAddress: merchant,
    merchantName: "Test shop",
    clientName: "Sample",
    items: [{ description: "Coffee", quantity: 1, unitPrice: 3 }],
    currency: "USD",
    isDemo: true,
  });
  const created = named("invoice_created");
  assert.equal(created.length, 1);
  assert.equal(created[0].distinctId, merchant);
  assert.deepEqual(created[0].properties, {
    environment: "test",
    source: "app",
    kind: "direct",
    currency: "EUR",
    item_count: 2,
    has_due_date: true,
  });
  const sent = JSON.stringify(events);
  for (const secret of ["Ada", "ada@example.com", "Consulting", "Thanks!"]) assert.ok(!sent.includes(secret), `${secret} leaked`);
});

test("a recorded payment sends invoice_paid with its dollar value and time to pay; the sample invoice doesn't", async () => {
  const inv = await createInvoice({
    merchantAddress: merchant,
    merchantName: "Test shop",
    clientName: "Client",
    items: [{ description: "Work", quantity: 1, unitPrice: 12.5 }],
    currency: "USD",
  });
  const paidAt = new Date(inv.createdAt.getTime() + 90 * 60_000);
  countPaid({ ...inv, status: "paid", paidUsd: "12.50", paidAt }, "USDT", "recovery");
  countPaid({ ...inv, isDemo: true, status: "paid", paidUsd: "1.00", paidAt }, "NIM", "hash");
  assert.deepEqual(
    named("invoice_paid").map((e) => e.properties),
    [
      {
        environment: "test",
        source: "app",
        asset: "USDT",
        via: "recovery",
        currency: "USD",
        kind: "direct",
        amount_usd: 12.5,
        minutes_to_pay: 90,
      },
    ],
  );
});

test("a withdrawal's final state is sent once, by the update that won", async () => {
  const created = new Date(Date.now() - 20 * 60_000);
  const [w] = await db
    .insert(schema.withdrawals)
    .values({
      id: "wd_analytics1",
      nimiqAddress: merchant,
      payWith: "NIM",
      chain: "polygon",
      asset: "USDC",
      destination: "0x0000000000000000000000000000000000000001",
      receiveAmount: "10000000", // 10 USDC (6 decimals)
      status: "delivering",
      statusHistory: [{ status: "delivering", at: created.toISOString() }],
      createdAt: created,
      updatedAt: created,
    })
    .returning();
  await setStatus(w, "delivered");
  await setStatus(w, "delivered"); // a slower caller with the old row: loses, sends nothing
  const delivered = named("withdrawal_delivered");
  assert.equal(delivered.length, 1);
  assert.equal(delivered[0].distinctId, merchant);
  assert.equal(delivered[0].properties.destination_chain, "polygon");
  assert.equal(delivered[0].properties.token, "USDC");
  assert.equal(delivered[0].properties.amount_usd, 10);
  assert.equal(delivered[0].properties.minutes, 20);
});
