// Checks the health numbers sent to Sentry: which requests are always, never or sometimes traced
// (sentry-options.ts traceRate); outside-service calls counted as ok, retry or failed with their
// duration (lib/clients/shared.ts), against a stand-in service on localhost; a withdrawal's status
// change; and the open-withdrawals gauge. Sentry is replaced by a recorder, so nothing is sent.
// Runs against an in-memory PGlite, never .data or a real database.
// Run: bun test tests/health-metrics.test.ts
import { mock, test, beforeEach, afterAll } from "bun:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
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
beforeEach(() => void (recorded.length = 0));
const named = (prefix: string) => recorded.filter((m) => m.name.startsWith(prefix));

memoryDb();

// A stand-in outside service: answers with whatever status the test sets.
let status = 200;
const service = createServer((req, res) => {
  req.resume();
  req.on("end", () => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end("{}");
  });
});
await new Promise<void>((r) => service.listen(0, "127.0.0.1", r));
afterAll(() => void service.close());
const baseUrl = `http://127.0.0.1:${(service.address() as AddressInfo).port}`;

const { traceRate } = await import("../src/lib/sentry-options.ts");
const { serviceHttp } = await import("../src/lib/clients/shared.ts");
const { reportOpenWithdrawals, setStatus } = await import("../src/lib/withdraw/service.ts");
const { getDb } = await import("../src/lib/db/index.ts");
const db = await getDb();

test("requests that move money are always traced, polling and Sentry's tunnel never, the rest at the base rate", () => {
  for (const name of [
    "POST /api/invoices/[id]/quote",
    "POST /api/invoices/[id]/verify",
    "POST /api/invoices/[id]/payin",
    "GET /api/invoices/[id]/payin/[payinId]",
    "POST /api/withdraw",
    "GET /api/withdraw/[id]",
    "POST /api/cheques/[id]/claim",
    "POST /api/transfers/[id]/verify",
  ])
    assert.equal(traceRate(name, "", 0.1), 1, name);
  for (const name of ["GET /api/rates", "POST /monitoring", "/monitoring?o=1&p=2"]) assert.equal(traceRate(name, "", 0.1), 0, name);
  for (const name of ["GET /api/invoices", "GET /api/invoices/[id]", "/i/[id]", "GET /api/ratesheet", "POST /api/withdrawals-report"])
    assert.equal(traceRate(name, "", 0.1), 0.1, name);
  // The path counts too, when the name is generic.
  assert.equal(traceRate("GET", "/api/withdraw/balance", 0.1), 1);
});

test("an outside service that answers counts one ok call with its duration", async () => {
  status = 200;
  await serviceHttp({ service: "stand-in", baseUrl }).get("/thing");
  assert.deepEqual(
    named("upstream").map((m) => [m.kind, m.name, m.attributes]),
    [
      ["count", "upstream.request", { service: "stand-in", outcome: "ok" }],
      ["distribution", "upstream.duration", { service: "stand-in", outcome: "ok" }],
    ],
  );
});

test("a failing outside service counts each retry, then one failure", async () => {
  status = 503;
  await assert.rejects(serviceHttp({ service: "stand-in", baseUrl, retries: 1 }).get("/thing"));
  assert.deepEqual(
    named("upstream.request").map((m) => m.attributes?.outcome),
    ["retry", "failed"],
  );
});

const insertWithdrawal = async (id: string, status: schema.Withdrawal["status"]) =>
  (
    await db
      .insert(schema.withdrawals)
      .values({
        id,
        nimiqAddress: "NQ00 TEST 0000 0000 0000 0000 0000 0000 0000",
        payWith: "NIM",
        chain: "polygon",
        asset: "USDC",
        destination: "0x0000000000000000000000000000000000000001",
        receiveAmount: "10000000",
        status,
        statusHistory: [{ status, at: new Date().toISOString() }],
      })
      .returning()
  )[0];

test("a withdrawal's status change is counted once, by the update that won", async () => {
  const w = await insertWithdrawal("wd_health1", "swapping");
  await setStatus(w, "delivering");
  await setStatus(w, "delivering"); // a slower caller with the old row: loses, counts nothing
  assert.deepEqual(
    named("withdrawal.transition").map((m) => m.attributes),
    [{ to: "delivering" }],
  );
});

test("the open-withdrawals gauge counts each in-progress status, zeros included, at most once a minute", async () => {
  await db.delete(schema.withdrawals);
  await insertWithdrawal("wd_open1", "paying");
  await insertWithdrawal("wd_open2", "paying");
  await insertWithdrawal("wd_open3", "delivering");
  await insertWithdrawal("wd_done1", "delivered");
  const now = Date.now();
  const counts = await reportOpenWithdrawals(now);
  assert.deepEqual(counts, { requested: 0, quoted: 0, paying: 2, swapping: 0, delivering: 1, refund_pending: 0 });
  const gauges = named("withdrawal.open");
  assert.equal(gauges.length, 6);
  assert.deepEqual(
    gauges.find((g) => g.attributes?.status === "paying"),
    { kind: "gauge", name: "withdrawal.open", value: 2, attributes: { status: "paying" } },
  );
  assert.equal(await reportOpenWithdrawals(now + 30_000), null); // too soon: no query, no gauge
});
