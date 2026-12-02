import "server-only";
import { after } from "next/server";
import { PostHog } from "posthog-node";
import { logger } from "./logger";

// Business events for PostHog, sent from the server where each change is saved, so they count what
// actually happened: payments the worker finds after the payer left, cross-chain payments, recurring
// invoices, withdrawals. The browser only sends what it alone can see (views, clicks, drop-off).
// See OBSERVABILITY-PLAN.md, section 3.
//
// Rules:
//   - `merchant` is the merchant's wallet address, the same distinct id the browser uses after sign-in,
//     so server and browser events land on the same person.
//   - Properties are short codes, counts and amounts. Never names, emails, notes, line items, URLs.
//   - Names are stable: dashboards depend on them.
//   - Off without NEXT_PUBLIC_POSTHOG_KEY and NEXT_PUBLIC_POSTHOG_HOST (tests, CI, contributors).

export type AnalyticsEvent =
  // merchants
  | "merchant_signed_up"
  | "merchant_signed_in"
  | "merchant_profile_updated"
  // invoices and schedules
  | "invoice_created"
  | "invoice_cancelled"
  | "invoice_expired"
  | "invoices_exported"
  | "recurring_invoice_started"
  | "invoice_scheduled"
  | "recurring_schedule_changed"
  | "recurring_client_unsubscribed"
  // payments
  | "payment_quote_created"
  | "invoice_paid"
  | "payment_issue_found"
  | "payin_started"
  | "payin_completed"
  | "payin_unmatched"
  | "payin_refunded"
  | "payin_failed"
  | "payin_expired"
  // withdrawals
  | "withdrawal_requested"
  | "withdrawal_delivered"
  | "withdrawal_cancelled"
  | "withdrawal_expired"
  | "withdrawal_refunded"
  | "withdrawal_failed"
  | "withdrawal_waitlist_joined"
  // cheques, products, goals, clients
  | "cheque_created"
  | "cheque_funded"
  | "cheque_cashed"
  | "cheque_cancelled"
  | "product_created"
  | "product_updated"
  | "product_deleted"
  | "earnings_goal_created"
  | "earnings_goal_updated"
  | "earnings_goal_deleted"
  | "client_saved"
  | "client_deleted"
  // gift cards and prepaid balances
  | "gift_card_issued"
  | "gift_card_activated"
  | "gift_card_used"
  | "gift_card_removed"
  | "prepaid_balance_started"
  // Pay with NimBill (stores)
  | "webhook_endpoint_saved"
  | "webhook_endpoint_deleted"
  | "webhook_secret_rotated"
  | "webhook_test_sent"
  | "webhook_endpoint_warned"
  | "webhook_endpoint_removed"
  // the worker itself (not a merchant: no person profile)
  | "worker_started";

export type AnalyticsProps = Record<string, string | number | boolean | null | undefined>;

const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const host = process.env.NEXT_PUBLIC_POSTHOG_HOST;
const environment = process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT || process.env.NODE_ENV || "development";

/** The part of the PostHog client this module uses, so tests can pass a recorder instead. */
type AnalyticsClient = Pick<PostHog, "capture" | "flush" | "shutdown">;

// Never from tests, even if a key is around: a test run must not land in the real project.
// disableGeoip: the server's location says nothing about the merchant.
let client: AnalyticsClient | null =
  key && host && process.env.NODE_ENV !== "test" ? new PostHog(key, { host, flushAt: 20, flushInterval: 5_000, disableGeoip: true }) : null;

/** Tests only: record events with a stand-in client (or turn analytics off again with null). */
export function setAnalyticsClientForTests(c: AnalyticsClient | null) {
  client = c;
}

/** "app" (Vercel) or "worker" (Fly). The worker sets it on start. */
let source: "app" | "worker" = "app";
export function setAnalyticsSource(s: "app" | "worker") {
  source = s;
}

/**
 * Record a business event for a merchant. Never throws and never waits: in a request, the queue is
 * sent after the response (Next.js `after`), because a serverless function freezes once it has
 * answered; in the worker, it is sent every few seconds and at exit (`shutdownAnalytics`).
 */
export function track(event: AnalyticsEvent, merchant: string, props: AnalyticsProps = {}) {
  if (!client) return;
  try {
    const properties: Record<string, unknown> = { environment, source };
    for (const [k, v] of Object.entries(props)) if (v !== undefined) properties[k] = v;
    if (event === "worker_started") properties.$process_person_profile = false;
    client.capture({ distinctId: merchant, event, properties });
    scheduleFlush();
  } catch (e) {
    logger.warn("analytics event not sent", { event, error: (e as Error).message });
  }
}

/** One flush per event: a shared "already scheduled" flag could leave one request relying on another's. */
function scheduleFlush() {
  try {
    after(flushAnalytics);
  } catch {
    // Not inside a request (the worker, a script): the client's own timer sends the queue.
  }
}

/** Send everything queued. Safe to call any time; never throws. */
export async function flushAnalytics(): Promise<void> {
  await client?.flush().catch((e: Error) => logger.warn("analytics flush failed", { error: e.message }));
}

/** Send everything queued and stop. For the worker's exit. */
export async function shutdownAnalytics(timeoutMs = 3_000): Promise<void> {
  await client?.shutdown(timeoutMs).catch(() => {});
}

/** Minutes between two moments, rounded, for "how long did it take" properties. */
export const minutesBetween = (from: Date, to: Date) => Math.max(0, Math.round((to.getTime() - from.getTime()) / 60_000));
