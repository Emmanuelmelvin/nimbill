import "server-only";
import * as Sentry from "@sentry/nextjs";
import type { AppError } from "./errors";
import { logger } from "./logger";

/**
 * Health metrics (Sentry Metrics; no-ops without a DSN): is the app working. Business numbers
 * (invoices created, paid…) are PostHog events (lib/analytics.ts). Keep names stable: dashboards and
 * alerts depend on them.
 */
export const metrics = {
  apiError: (code: string, status: number) => Sentry.metrics.count("api.error", 1, { attributes: { code, status: String(status) } }),
  // Worker health (worker/observe.ts).
  workerJobDuration: (job: string, ms: number) =>
    Sentry.metrics.distribution("worker.job.duration", ms, { unit: "millisecond", attributes: { job } }),
  workerJobFailed: (job: string) => Sentry.metrics.count("worker.job.failed", 1, { attributes: { job } }),
  // Outside services: the HTTP ones through lib/clients/shared.ts, plus polygon.ts and withdraw/lendaswap.ts.
  /** One call to an outside service: answered (ok), about to be retried, or failed for good. */
  upstream: (service: string, outcome: "ok" | "retry" | "failed", ms?: number) => {
    Sentry.metrics.count("upstream.request", 1, { attributes: { service, outcome } });
    if (ms !== undefined && outcome !== "retry")
      Sentry.metrics.distribution("upstream.duration", ms, { unit: "millisecond", attributes: { service, outcome } });
  },
  /** CoinGecko failed and a cached price (under the stale limit) was used instead. */
  ratesStale: () => Sentry.metrics.count("rates.stale", 1),
  /** An email through Resend: sent, or failed (skipped ones, like no address on file, aren't counted). */
  emailSent: (
    kind:
      | "paid"
      | "payer_receipt"
      | "recurring_client"
      | "recurring_merchant"
      | "recurring_unsubscribed"
      | "webhook_warning"
      | "webhook_removed",
    outcome: "sent" | "failed",
  ) => Sentry.metrics.count("email.sent", 1, { attributes: { kind, outcome } }),
  /** A withdrawal or cross-chain payment moved to a new status (counted by the update that won). */
  statusChange: (what: "withdrawal" | "payin", to: string) => Sentry.metrics.count(`${what}.transition`, 1, { attributes: { to } }),
  /** How many withdrawals or cross-chain payments are open, by status: measured by the worker job that moves them. */
  openCount: (what: "withdrawal" | "payin", status: string, n: number) =>
    Sentry.metrics.gauge(`${what}.open`, n, { attributes: { status } }),
  // Store webhooks (lib/webhook-delivery.ts, lib/webhook-health.ts).
  /** One real send to a store: delivered (2xx), will be retried, or failed for good after the last retry. */
  webhookAttempt: (outcome: "delivered" | "retry" | "failed", event: string, status: number | null, ms: number) => {
    const response = responseClass(status);
    Sentry.metrics.count("webhook.attempt", 1, { attributes: { outcome, event, response } });
    Sentry.metrics.distribution("webhook.duration", ms, { unit: "millisecond", attributes: { event, response } });
  },
  /** An event given up on without sending it (no URL anymore, event turned off…), or our own error. */
  webhookNotSent: (event: string, reason: "no_endpoint" | "event_off" | "disabled_too_long" | "invoice_gone" | "error") =>
    Sentry.metrics.count("webhook.not_sent", 1, { attributes: { event, reason } }),
  /** Events that should have been sent over a minute ago and still wait: delivery isn't keeping up. */
  webhookBacklog: (overdue: number) => Sentry.metrics.gauge("webhook.backlog", overdue),
  webhookEndpoint: (action: "warned" | "removed") => Sentry.metrics.count("webhook.endpoint", 1, { attributes: { action } }),
};

/** "2xx", "4xx", "5xx"…, or "none" when the store never answered (timeout, refused, DNS). */
export function responseClass(status: number | null): string {
  return status === null ? "none" : `${Math.floor(status / 100)}xx`;
}

/**
 * Report a handled error. 4xx are expected (logged as warnings); 5xx are bugs or outages
 * (logged as errors and sent to Sentry as issues). Sentry calls are no-ops without a DSN.
 */
export function reportError(err: AppError, context: Record<string, unknown> = {}) {
  const entry = { code: err.code, status: err.status, service: err.service, ...context, details: err.details };
  metrics.apiError(err.code, err.status);
  if (err.status < 500) {
    logger.warn(err.message, entry); // expected: no stack trace needed
    return;
  }
  logger.error(err.message, { ...entry, cause: err.cause });
  Sentry.captureException(err.cause instanceof Error && err.code === "INTERNAL" ? err.cause : err, {
    tags: { code: err.code, ...(err.service ? { service: err.service } : {}) },
    extra: { ...context, details: err.details },
  });
}

/**
 * Problems where money can be stuck or a merchant isn't told what happened. Each one becomes a
 * Sentry issue tagged `problem` and `area`, and the "Money problem" alert emails on it. Keep the
 * codes stable: the alert and its searches depend on them.
 */
const PROBLEMS = {
  withdrawal_needs_human: "money", // the swap provider reported a state we don't handle
  withdrawal_stuck: "money", // paid, but not delivered after 30 minutes
  swap_mismatch: "money", // the provider created a different swap than we asked for
  payin_failed: "money", // a payment from another chain failed at 1Click
  recurring_generation_failed: "money", // a due recurring invoice wasn't created
  recurring_claim_release_failed: "money", // a recurring cycle was skipped
  webhook_delivery_error: "webhooks", // our own fault while delivering a store webhook
  webhook_event_not_recorded: "webhooks", // a store webhook wasn't queued
} as const;

export type ProblemCode = keyof typeof PROBLEMS;

/**
 * Report a problem that needs a human. Writes the same error log as before, and sends a Sentry
 * issue (a no-op without a DSN).
 *
 * `subject` is the one thing affected (a withdrawal or payin id): each subject gets its own issue,
 * so a second stuck withdrawal is a new alert, while the same one reported again by the next worker
 * run only adds an event to its issue. Without a subject, every report of this problem shares one issue.
 */
export function reportProblem(
  problem: ProblemCode,
  message: string,
  context: Record<string, unknown> = {},
  opts: { subject?: string; error?: unknown } = {},
) {
  const { subject, error } = opts;
  const errorMessage = error === undefined ? undefined : error instanceof Error ? error.message : String(error);
  logger.error(message, { problem, ...context, ...(errorMessage !== undefined ? { error: errorMessage } : {}) });
  const capture = {
    level: "error" as const,
    tags: { problem, area: PROBLEMS[problem] },
    fingerprint: subject ? [problem, subject] : [problem],
    extra: { ...context, ...(subject ? { subject } : {}), ...(errorMessage !== undefined ? { error: errorMessage } : {}) },
  };
  // Always an Error named after the problem, so the issue reads "withdrawal_stuck: withdrawal stuck
  // for over 30 minutes" (a plain message gets named after this function instead). An underlying
  // error is kept, with its stack, as the cause, which Sentry shows underneath.
  const err = new Error(message, error instanceof Error ? { cause: error } : undefined);
  err.name = problem;
  Sentry.captureException(err, capture);
}
