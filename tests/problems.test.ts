// Checks reportProblem (src/lib/observability.ts): money problems become Sentry issues with the
// right tags and grouping, a stuck withdrawal found by the worker job is reported once per
// withdrawal, and emails in extra context are scrubbed before sending. Sentry is replaced by a
// recorder, so nothing is sent. Runs against an in-memory PGlite, never .data or a real database.
// Run: bun test tests/problems.test.ts
import { mock, test, beforeEach } from "bun:test";
import assert from "node:assert/strict";
import * as schema from "../src/lib/db/schema.ts";
import { memoryDb } from "./memory-db.ts";

// No real Sentry: bun loads .env.local, which may hold a DSN.
delete process.env.NEXT_PUBLIC_SENTRY_DSN;

// What reportProblem passes to Sentry alongside the error.
type Ctx = { level?: string; tags?: Record<string, string>; fingerprint?: string[]; extra: Record<string, unknown> };
type Call = { kind: "message" | "exception"; subject: unknown; ctx: Ctx };
const calls: Call[] = [];
mock.module("@sentry/nextjs", () => ({
  captureMessage: (message: string, ctx: Ctx) => calls.push({ kind: "message", subject: message, ctx }),
  captureException: (error: unknown, ctx: Ctx) => calls.push({ kind: "exception", subject: error, ctx }),
  metrics: { count: () => {}, gauge: () => {}, distribution: () => {} },
}));
beforeEach(() => void (calls.length = 0));

memoryDb();

const { reportProblem } = await import("../src/lib/observability.ts");
const { reportStuckWithdrawals, STUCK_AFTER_MS } = await import("../src/lib/withdraw/service.ts");
const { getDb } = await import("../src/lib/db/index.ts");
const { sentryOptions } = await import("../src/lib/sentry-options.ts");

test("a problem with a subject becomes its own issue, tagged for the alert", () => {
  reportProblem("withdrawal_needs_human", "withdrawal needs a human", { providerStatus: "weird" }, { subject: "wd_1" });
  assert.equal(calls.length, 1);
  const [c] = calls;
  assert.equal(c.kind, "exception");
  assert.ok(c.subject instanceof Error);
  // Named after the problem, so the Sentry issue reads "withdrawal_needs_human: withdrawal needs a human".
  assert.equal((c.subject as Error).name, "withdrawal_needs_human");
  assert.equal((c.subject as Error).message, "withdrawal needs a human");
  assert.equal((c.subject as Error).cause, undefined);
  assert.equal(c.ctx.level, "error");
  assert.deepEqual(c.ctx.tags, { problem: "withdrawal_needs_human", area: "money" });
  assert.deepEqual(c.ctx.fingerprint, ["withdrawal_needs_human", "wd_1"]);
  assert.equal(c.ctx.extra.providerStatus, "weird");
  assert.equal(c.ctx.extra.subject, "wd_1");
});

test("without a subject, every report of a problem shares one issue", () => {
  reportProblem("webhook_event_not_recorded", "webhook event not recorded", { invoiceId: "inv_1" });
  assert.deepEqual(calls[0].ctx.fingerprint, ["webhook_event_not_recorded"]);
  assert.deepEqual(calls[0].ctx.tags, { problem: "webhook_event_not_recorded", area: "webhooks" });
});

test("an underlying error is kept as the cause of an issue named after the problem", () => {
  const cause = new Error("connection refused");
  reportProblem("webhook_delivery_error", "webhook delivery error", { eventId: "evt_1" }, { error: cause });
  assert.equal(calls.length, 1);
  const [c] = calls;
  assert.equal(c.kind, "exception");
  assert.ok(c.subject instanceof Error);
  assert.equal((c.subject as Error).name, "webhook_delivery_error");
  assert.equal((c.subject as Error).message, "webhook delivery error");
  assert.equal((c.subject as Error).cause, cause);
  assert.equal(c.ctx.extra.error, "connection refused");
});

test("the stuck-withdrawal job reports each stuck withdrawal once, and skips recent or finished ones", async () => {
  const db = await getDb();
  const old = new Date(Date.now() - STUCK_AFTER_MS - 60_000);
  const row = (id: string, status: schema.Withdrawal["status"], createdAt: Date) => ({
    id,
    nimiqAddress: "NQ00 TEST 0000 0000 0000 0000 0000 0000 0000",
    payWith: "NIM" as const,
    chain: "polygon",
    asset: "USDC",
    destination: "0x0000000000000000000000000000000000000001",
    receiveAmount: "10000000",
    status,
    statusHistory: [{ status, at: createdAt.toISOString() }],
    createdAt,
    updatedAt: createdAt,
  });
  await db
    .insert(schema.withdrawals)
    .values([
      row("wd_stuck1", "swapping", old),
      row("wd_stuck2", "delivering", old),
      row("wd_recent", "swapping", new Date()),
      row("wd_done", "delivered", old),
    ]);

  assert.equal(await reportStuckWithdrawals(), 2);
  assert.deepEqual(calls.map((c) => c.ctx.fingerprint).sort(), [
    ["withdrawal_stuck", "wd_stuck1"],
    ["withdrawal_stuck", "wd_stuck2"],
  ]);
  for (const c of calls) assert.deepEqual(c.ctx.tags, { problem: "withdrawal_stuck", area: "money" });
});

test("emails in extra context are removed before an event is sent", () => {
  const event = sentryOptions.beforeSend({
    type: undefined,
    extra: { error: "Resend rejected merchant@example.com", nested: { list: ["client@shop.io ok"] }, count: 3 },
  } as Parameters<typeof sentryOptions.beforeSend>[0]);
  assert.deepEqual(event.extra, { error: "Resend rejected [email]", nested: { list: ["[email] ok"] }, count: 3 });
});
