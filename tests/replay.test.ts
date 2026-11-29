// Checks the session replay rules (src/lib/client/replay.ts): which pages count as payer pages
// (never recorded), and that recording is stopped on the way into one and resumed on the way out,
// once each, as the app navigates.
// Run: bun test tests/replay.test.ts
import { test } from "bun:test";
import assert from "node:assert/strict";
import { REPLAY_MASKING, isPayerPage, replayGuard } from "../src/lib/client/replay.ts";

test("payer pages are pay by number, boards, invoices, receipts, cheques and unsubscribe links", () => {
  for (const p of ["/pay", "/pay/merci", "/i/abc123", "/i/abc123/receipt", "/c/chq_1", "/r/rec_1/unsubscribe"])
    assert.equal(isPayerPage(p), true, p);
});

test("merchant pages and look-alike paths are not payer pages", () => {
  for (const p of ["/", "/invoices", "/new", "/withdraw", "/settings", "/board", "/cheques", "/privacy", "/payouts", "/items"])
    assert.equal(isPayerPage(p), false, p);
});

test("everything typed and all text is masked", () => {
  assert.deepEqual(REPLAY_MASKING, { maskAllInputs: true, maskTextSelector: "*" });
});

test("recording stops on the way into a payer page and resumes on the way out, once each", () => {
  const calls: string[] = [];
  const onNavigate = replayGuard(
    "/invoices",
    () => calls.push("stop"),
    () => calls.push("start"),
  );
  onNavigate("/new"); // merchant to merchant: nothing
  onNavigate("/i/abc"); // into a payer page
  onNavigate("/i/abc/receipt"); // payer to payer: nothing
  onNavigate("/invoices"); // back out
  assert.deepEqual(calls, ["stop", "start"]);
});

test("starting on a payer page, recording only resumes after leaving it", () => {
  const calls: string[] = [];
  const onNavigate = replayGuard(
    "/pay/merci",
    () => calls.push("stop"),
    () => calls.push("start"),
  );
  onNavigate("/i/abc");
  assert.deepEqual(calls, []);
  onNavigate("/");
  assert.deepEqual(calls, ["start"]);
});
