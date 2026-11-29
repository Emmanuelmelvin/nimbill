// Checks how the worker reports on itself (worker/observe.ts): the heartbeat sends at most one
// check-in a minute with the monitor's settings, and each job run is traced, timed and, when it
// fails, reported without throwing. Sentry is replaced by a recorder, so nothing is sent.
// Run: bun test tests/worker-observe.test.ts
import { mock, test, beforeEach } from "bun:test";
import assert from "node:assert/strict";

// No real Sentry: bun loads .env.local, which may hold a DSN.
delete process.env.NEXT_PUBLIC_SENTRY_DSN;

type MonitorConfig = { schedule?: unknown; checkinMargin?: number; failureIssueThreshold?: number };
type MetricOpts = { attributes?: Record<string, unknown> };
const checkIns: { checkIn: Record<string, unknown>; config: MonitorConfig }[] = [];
const spans: Record<string, unknown>[] = [];
const exceptions: { error: unknown; ctx: { tags?: Record<string, string> } }[] = [];
const metrics: { kind: string; name: string; value: number; opts: MetricOpts }[] = [];
mock.module("@sentry/nextjs", () => ({
  captureCheckIn: (checkIn: Record<string, unknown>, config: MonitorConfig) => {
    checkIns.push({ checkIn, config });
    return "id";
  },
  startSpan: (opts: Record<string, unknown>, fn: () => unknown) => {
    spans.push(opts);
    return fn();
  },
  captureException: (error: unknown, ctx: { tags?: Record<string, string> }) => exceptions.push({ error, ctx }),
  captureMessage: () => {},
  metrics: {
    count: (name: string, value: number, opts: MetricOpts) => metrics.push({ kind: "count", name, value, opts }),
    distribution: (name: string, value: number, opts: MetricOpts) => metrics.push({ kind: "distribution", name, value, opts }),
    gauge: () => {},
  },
}));
beforeEach(() => {
  checkIns.length = 0;
  spans.length = 0;
  exceptions.length = 0;
  metrics.length = 0;
});

const { createHeartbeat, runJobObserved, MONITOR_SLUG, HEARTBEAT_EVERY_MS } = await import("../worker/observe.ts");

test("the heartbeat checks in at most once a minute", () => {
  let now = 1_000_000;
  const beat = createHeartbeat(() => now);
  assert.equal(beat(), true); // the first call always checks in
  now += 2_000;
  assert.equal(beat(), false); // the next deliver run, 2 s later
  now += HEARTBEAT_EVERY_MS - 2_000;
  assert.equal(beat(), true); // a minute after the first
  assert.equal(checkIns.length, 2);
});

test("check-ins carry the monitor and its schedule, so Sentry creates it", () => {
  createHeartbeat(() => 0)();
  const [{ checkIn, config }] = checkIns;
  assert.deepEqual(checkIn, { monitorSlug: MONITOR_SLUG, status: "ok" });
  assert.deepEqual(config.schedule, { type: "interval", value: 1, unit: "minute" });
  assert.equal(config.checkinMargin, 2);
  assert.equal(config.failureIssueThreshold, 2);
});

test("a job that works is traced and timed, with no issue", async () => {
  const result = await runJobObserved("expire", async () => 3);
  assert.equal(result.ok, true);
  assert.deepEqual(spans, [{ name: "worker.expire", op: "worker.job", forceTransaction: true }]);
  assert.equal(exceptions.length, 0);
  assert.deepEqual(
    metrics.map((m) => [m.kind, m.name, m.opts.attributes]),
    [["distribution", "worker.job.duration", { job: "expire" }]],
  );
});

test("a job that throws is reported, counted and timed, and doesn't throw", async () => {
  const boom = new Error("database is gone");
  const result = await runJobObserved("watch", async () => {
    throw boom;
  });
  assert.equal(result.ok, false);
  assert.equal(exceptions.length, 1);
  assert.equal(exceptions[0].error, boom);
  assert.deepEqual(exceptions[0].ctx.tags, { job: "watch" });
  assert.deepEqual(
    metrics.map((m) => [m.kind, m.name, m.opts.attributes]),
    [
      ["count", "worker.job.failed", { job: "watch" }],
      ["distribution", "worker.job.duration", { job: "watch" }],
    ],
  );
});
