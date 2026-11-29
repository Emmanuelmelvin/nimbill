// How the worker reports on itself to Sentry: a heartbeat that says it's alive, and for every job
// run a trace, its duration, and an issue when it fails. Kept apart from index.ts (which starts the
// worker on import) so it can be tested. All of it is a no-op without NEXT_PUBLIC_SENTRY_DSN.
import * as Sentry from "@sentry/nextjs";
import { logger } from "../src/lib/logger";
import { metrics } from "../src/lib/observability";

/** The Sentry Cron monitor. Keep the slug stable: the "Worker down" alert depends on it. */
export const MONITOR_SLUG = "nimbill-worker";
export const HEARTBEAT_EVERY_MS = 60_000;

/**
 * Sent with every check-in, so Sentry creates or updates the monitor itself. A check-in is expected
 * every minute. Two misses in a row (after a 2-minute grace period each) open an issue, so a deploy's
 * restart never counts. The first check-in after that resolves it.
 */
export const MONITOR_CONFIG = {
  schedule: { type: "interval", value: 1, unit: "minute" },
  checkinMargin: 2,
  failureIssueThreshold: 2,
  recoveryThreshold: 1,
  timezone: "UTC",
} satisfies Parameters<typeof Sentry.captureCheckIn>[1];

/**
 * Returns a function to call after each successful run of the `deliver` job. It sends an "ok"
 * check-in at most once a minute. Tied to that job rather than a timer, so a worker whose process
 * is up but whose job loop is stuck, or whose database is gone, stops checking in too.
 */
export function createHeartbeat(now: () => number = Date.now) {
  let last = -Infinity;
  return function beat(): boolean {
    const t = now();
    if (t - last < HEARTBEAT_EVERY_MS) return false;
    last = t;
    Sentry.captureCheckIn({ monitorSlug: MONITOR_SLUG, status: "ok" }, MONITOR_CONFIG);
    return true;
  };
}

/**
 * Run one job. It's traced as its own transaction (`worker.<name>`, sampled), its duration is
 * recorded, and a failure is logged and sent as an issue tagged with the job's name. Never throws.
 */
export async function runJobObserved(name: string, run: () => Promise<unknown>): Promise<{ ms: number; ok: boolean }> {
  const started = Date.now();
  let ok = true;
  try {
    await Sentry.startSpan({ name: `worker.${name}`, op: "worker.job", forceTransaction: true }, () => run());
  } catch (e) {
    ok = false;
    logger.error(`worker: ${name} failed`, { error: (e as Error).message });
    Sentry.captureException(e, { tags: { job: name } });
    metrics.workerJobFailed(name);
  }
  const ms = Date.now() - started;
  metrics.workerJobDuration(name, ms);
  return { ms, ok };
}
