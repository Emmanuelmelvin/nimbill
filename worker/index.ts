// NimBill webhook worker ("Pay with NimBill").
//
// A separate long-running process, hosted apart from the web app (which runs on Vercel). It never
// listens on a port: it only reads the same Postgres database and makes outgoing requests.
//
//   deliver   every 2 s   send queued webhook_events to stores, signed, with retries (and report the backlog)
//   watch     every 15 s  look on-chain for payments to store invoices nobody is watching, and for
//                         NIM that carried an invoice's memo but didn't pay it (invoice.payment_issue)
//   expire    every 60 s  mark store invoices past their expiry "expired" (invoice.expired)
//   sweep     every 60 s  queue webhooks for paid or expired store invoices that are missing one
//   recurring every 5 min generate due invoices for active recurring schedules and email them
//   health    every 5 min warn merchants whose URL keeps failing, then remove it (webhook-health.ts)
//   withdraw  every 5 s   move open withdrawals forward: claim swaps, confirm delivery on-chain
//   stuck     every 5 min log withdrawals paid but not delivered after 30 minutes
//   payin     every 10 s  follow payments from other chains (lib/payin): once the USDT reaches the
//                         merchant on Polygon, mark the invoice paid, even after the client closed the page
//
// It runs the app's own code from src/lib (one set of payment rules, one schema), loaded by
// worker/loader.mjs. Start it with `bun run worker`, or `bun run worker -- --once` to run every
// job one time and exit. See worker/README.md.
import "./sentry"; // first, so Sentry is running before the app code loads
import * as Sentry from "@sentry/nextjs";
import { env, isProd } from "../src/lib/env";
import { getDb } from "../src/lib/db";
import { logger } from "../src/lib/logger";
import { createHeartbeat, runJobObserved } from "./observe";
import { setAnalyticsSource, shutdownAnalytics, track } from "../src/lib/analytics";
import { advanceDueRecurring } from "../src/lib/recurring";
import { deliverDue, reportBacklog, sweepMissedEvents } from "../src/lib/webhook-delivery";
import { checkEndpointHealth } from "../src/lib/webhook-health";
import { expireStoreInvoices, watchStoreInvoices } from "../src/lib/webhook-watch";
import { advanceOpenPayins, payinsLive, reportOpenPayins } from "../src/lib/payin/service";
import { advanceOpenWithdrawals, reportOpenWithdrawals, reportStuckWithdrawals, withdrawalsLive } from "../src/lib/withdraw/service";

type Job = { name: string; everyMs: number; run: () => Promise<unknown> };

const JOBS: Job[] = [
  // Keep going while a full batch came back, so a backlog drains quickly.
  {
    name: "deliver",
    everyMs: 2_000,
    run: async () => {
      while ((await deliverDue(20)) === 20 && !stopping);
      await reportBacklog(); // webhook.backlog, at most once a minute
    },
  },
  { name: "watch", everyMs: 15_000, run: watchStoreInvoices },
  { name: "expire", everyMs: 60_000, run: () => expireStoreInvoices() },
  { name: "sweep", everyMs: 60_000, run: sweepMissedEvents },
  { name: "recurring", everyMs: 5 * 60_000, run: () => advanceDueRecurring() },
  { name: "health", everyMs: 5 * 60_000, run: () => checkEndpointHealth() },
  // Payments from other chains also advance while the pay screen is open; this finishes the rest.
  ...(payinsLive()
    ? [
        {
          name: "payin",
          everyMs: 10_000,
          run: async () => {
            await advanceOpenPayins();
            await reportOpenPayins(); // payin.open, at most once a minute
          },
        },
      ]
    : []),
  // Withdrawals only run where they are switched on (WITHDRAW_LIVE). They also advance whenever
  // the Withdraw screen asks for a status, but only this job finishes them once the app is closed.
  ...(withdrawalsLive()
    ? [
        {
          name: "withdraw",
          everyMs: 5_000,
          run: async () => {
            await advanceOpenWithdrawals();
            await reportOpenWithdrawals(); // withdrawal.open, at most once a minute
          },
        },
        { name: "stuck", everyMs: 5 * 60_000, run: reportStuckWithdrawals },
      ]
    : []),
];

// Business events from here are labelled source "worker" in PostHog.
setAnalyticsSource("worker");

let stopping = false;
const running = new Set<Promise<unknown>>();

/** Send what Sentry and PostHog still hold in memory, then exit. A bare process.exit would drop it. */
async function exit(code: number): Promise<never> {
  await Promise.all([shutdownAnalytics(), Sentry.close(3_000)]);
  process.exit(code);
}

function checkConfig() {
  const problems: string[] = [];
  if (isProd && !env.DATABASE_URL) problems.push("DATABASE_URL must point to the same Postgres database as the web app.");
  if (isProd && !env.WEBHOOK_KEY_SECRET) problems.push("WEBHOOK_KEY_SECRET must be the same value as on the web app.");
  if (isProd && !env.SITE_URL) problems.push("SITE_URL must be the web app's public address (used for invoice links in webhooks).");
  if (withdrawalsLive() && !env.WITHDRAW_MNEMONIC)
    problems.push("WITHDRAW_LIVE is on, so WITHDRAW_MNEMONIC must be the same recovery phrase as on the web app (it claims the swaps).");
  // The embedded dev database (.data/pglite) must only ever be open in one process: a `next dev`
  // and the worker on it at the same time each keep their own copy and overwrite each other.
  if (!isProd && !env.DATABASE_URL && !process.argv.includes("--embedded-db"))
    problems.push(
      "No DATABASE_URL. Give the web app and the worker the same Postgres DATABASE_URL, or stop `bun run dev` and run `bun run worker -- --embedded-db` to use the embedded database (never both at once).",
    );
  if (problems.length) {
    for (const p of problems) logger.error(`worker config: ${p}`);
    return false;
  }
  return true;
}

// The worker's "I'm alive" signal to Sentry Crons (worker/observe.ts). Off for --once runs, which
// exit on purpose: their missing check-ins would read as the worker going down.
const heartbeat = process.argv.includes("--once") ? () => false : createHeartbeat();

async function runJob(job: Job) {
  const { ms, ok } = await runJobObserved(job.name, job.run);
  if (ok && job.name === "deliver") heartbeat();
  return ms;
}

function schedule(job: Job) {
  if (stopping) return;
  const p = runJob(job).then((ms) => {
    running.delete(p);
    // Wait the full interval after a run finishes, so a slow run never overlaps the next one.
    if (!stopping) setTimeout(() => schedule(job), Math.max(0, job.everyMs - ms));
  });
  running.add(p);
}

async function main() {
  if (!checkConfig()) await exit(1);
  await getDb(); // connects and brings the schema up to date (the same idempotent SQL the app runs)

  if (process.argv.includes("--once")) {
    for (const job of JOBS) {
      const ms = await runJob(job);
      logger.info(`worker: ${job.name} done`, { ms });
    }
    await exit(0);
  }

  logger.info("worker started", { jobs: JOBS.map((j) => `${j.name}/${j.everyMs / 1000}s`).join(", ") });
  track("worker_started", "nimbill-worker", { scheduled_job_count: JOBS.length });
  for (const job of JOBS) schedule(job);

  const stop = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    logger.info("worker stopping", { signal });
    // Let deliveries in flight finish (each is capped at 10 s), then exit.
    await Promise.race([Promise.all(running), new Promise((r) => setTimeout(r, 15_000))]);
    await exit(0);
  };
  process.on("SIGTERM", () => void stop("SIGTERM"));
  process.on("SIGINT", () => void stop("SIGINT"));
}

main().catch(async (e) => {
  logger.error("worker crashed on start", { error: (e as Error).message });
  Sentry.captureException(e, { tags: { stage: "start" } });
  await exit(1);
});
