import "server-only";
import { and, asc, eq, inArray, lte, sql } from "drizzle-orm";
import { getDb, schema } from "./db";
import { amountDue, kindOfGiftCardId } from "./gift-card-ledger";
import type { Invoice, PaymentIssue, WebhookEvent } from "./db/schema";
import { logger } from "./logger";
import { metrics, reportProblem } from "./observability";
import { safePost } from "./safe-post";
import { siteUrl } from "./site";
import { recordAttempt } from "./webhook-health";
import { activeSecrets, getEndpoint, wantsEvent } from "./webhooks";
import { MAX_ATTEMPTS, RETRY_DELAYS_MIN } from "./webhook-policy";
import { signatureHeader } from "./webhook-signature";

// Sends what's queued in webhook_events. Run by the webhook worker (worker/index.ts), never by the
// web app: delivery makes outgoing calls to URLs merchants typed, so it lives on a host with no
// inbound traffic.
//
// Delivery is at least once. Every event keeps its id across retries, so stores drop duplicates by
// `id`. Events are claimed with a short lease (FOR UPDATE SKIP LOCKED inside one UPDATE), so several
// workers never send the same event at once, and a worker that dies mid-send only delays it.

/** Wait before retry n (after the first attempt fails, retry 1 waits 1 minute…). About 3 days in all. */
const RETRY_DELAYS_MS = RETRY_DELAYS_MIN.map((m) => m * 60_000);
/** Events nobody could deliver for this long (e.g. webhooks turned off) are given up on. */
export const MAX_EVENT_AGE_MS = 3 * 24 * 3600 * 1000;
/** How long a claimed event is reserved for the worker that took it. Longer than one delivery can take. */
const LEASE_MS = 60_000;
/** Webhooks turned off: look again this much later. */
const DISABLED_RECHECK_MS = 60 * 60_000;

export const USER_AGENT = "NimBill-Webhooks/1.0";

// ---------- payload ----------

/** The invoice as a store sees it in a webhook: everything public, plus the store's own reference and metadata. */
export function storeInvoice(inv: Invoice) {
  return {
    id: inv.id,
    number: inv.number,
    status: inv.status,
    reference: inv.reference,
    metadata: inv.metadata ?? {},
    payerName: inv.clientName,
    productId: inv.productId,
    items: inv.items,
    currency: inv.currency,
    total: inv.total,
    url: new URL(`/i/${inv.id}`, siteUrl()).toString(),
    createdAt: inv.createdAt.toISOString(),
    /** The last moment a price can be locked. invoice.expired follows once no lock can still be paid. */
    expiresAt: inv.expiresAt?.toISOString() ?? null,
    /**
     * Gift cards or prepaid balances taking `amount` (in `currency`) off the total, together. `kind`: the
     * first card's. `count`: how many cards. Null = none.
     */
    giftCard:
      inv.giftCardId && inv.creditApplied
        ? { amount: inv.creditApplied, kind: kindOfGiftCardId(inv.giftCardId), count: inv.giftCardCount ?? 1 }
        : null,
    /** What is left to pay on-chain after the gift cards, in `currency`. "0.00" once paid. */
    amountDue: inv.status === "paid" ? "0.00" : amountDue(inv),
    /** Null when a gift card paid the whole invoice (no coin moved), or while unpaid. */
    payment:
      inv.status === "paid" && inv.paidAsset
        ? {
            asset: inv.paidAsset,
            /** Smallest units: Luna for NIM (1 NIM = 100000), 6 decimals for USDT. Tip included. */
            amount: inv.paidAmount,
            rate: inv.paidRate,
            txHash: inv.paidTxHash,
            from: inv.paidFrom,
            paidAt: inv.paidAt?.toISOString() ?? null,
            tip: inv.paidTip,
            usd: inv.paidUsd,
          }
        : null,
  };
}
export type StoreInvoice = ReturnType<typeof storeInvoice>;

/** A made-up paid invoice for "Send test event", so a store can check its handler without paying. */
// Dated when the event was queued (not when it's sent), so retries and the Settings preview match.
function sampleInvoice(merchantAddress: string, eventId: string, now: Date): StoreInvoice {
  return {
    id: "test_invoice",
    number: "INV-TEST",
    status: "paid",
    reference: "test-order",
    metadata: { test: "true" },
    payerName: "Test payer",
    productId: null,
    items: [{ description: "Test item", quantity: 1, unitPrice: 1 }],
    currency: "USD",
    total: "1.00",
    url: new URL("/settings", siteUrl()).toString(),
    createdAt: now.toISOString(),
    expiresAt: null,
    giftCard: null,
    amountDue: "0.00",
    payment: {
      asset: "NIM",
      amount: "100000000",
      rate: "0.001",
      txHash: `test_${eventId}`,
      from: merchantAddress,
      paidAt: now.toISOString(),
      tip: null,
      usd: "1.00",
    },
  };
}

export async function buildPayload(ev: WebhookEvent): Promise<{
  id: string;
  type: string;
  createdAt: string;
  test: boolean;
  data: { invoice: StoreInvoice; issue?: PaymentIssue; giftCard?: UsedGiftCard };
} | null> {
  const base = { id: ev.id, type: ev.type, createdAt: ev.createdAt.toISOString() };
  if (ev.type === "webhook.test") return { ...base, test: true, data: { invoice: sampleInvoice(ev.merchantAddress, ev.id, ev.createdAt) } };
  const db = await getDb();
  const [inv] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, ev.invoiceId));
  if (!inv) return null;
  // invoice.payment_issue: the transaction as it was found, next to the invoice as it is now.
  const issue = ev.type === "invoice.payment_issue" && ev.issue ? { issue: ev.issue } : {};
  // invoice.gift_card_used: the one card this event is about (each card on an invoice sends its own).
  const used = ev.type === "invoice.gift_card_used" && ev.giftCardUseId ? await usedGiftCard(ev.giftCardUseId) : null;
  return { ...base, test: false, data: { invoice: storeInvoice(inv), ...issue, ...(used ? { giftCard: used } : {}) } };
}

/** One card's part of an invoice, as an invoice.gift_card_used event tells it. Never the code. */
async function usedGiftCard(useId: string) {
  const db = await getDb();
  const [row] = await db
    .select({
      useId: schema.giftCardUses.id,
      cardId: schema.giftCards.id,
      kind: schema.giftCards.kind,
      last4: schema.giftCards.codeLast4,
      amount: schema.giftCardUses.amount,
      status: schema.giftCardUses.status,
    })
    .from(schema.giftCardUses)
    .innerJoin(schema.giftCards, eq(schema.giftCards.id, schema.giftCardUses.giftCardId))
    .where(eq(schema.giftCardUses.id, useId));
  return row ?? null;
}
type UsedGiftCard = NonNullable<Awaited<ReturnType<typeof usedGiftCard>>>;

// ---------- claiming and sending ----------

/** Reserve up to `limit` due events for this worker. */
export async function claimDue(limit = 20): Promise<WebhookEvent[]> {
  const db = await getDb();
  const due = db
    .select({ id: schema.webhookEvents.id })
    .from(schema.webhookEvents)
    .where(and(eq(schema.webhookEvents.status, "pending"), lte(schema.webhookEvents.nextAttemptAt, sql`now()`)))
    .orderBy(asc(schema.webhookEvents.nextAttemptAt))
    .limit(limit)
    .for("update", { skipLocked: true });
  return db
    .update(schema.webhookEvents)
    .set({ nextAttemptAt: new Date(Date.now() + LEASE_MS) })
    .where(inArray(schema.webhookEvents.id, due))
    .returning();
}

async function finish(ev: WebhookEvent, changes: Partial<WebhookEvent>) {
  const db = await getDb();
  await db.update(schema.webhookEvents).set(changes).where(eq(schema.webhookEvents.id, ev.id));
}

/** Give up on an event without sending it. Counted as not sent (webhook.not_sent), with the reason. */
async function giveUp(ev: WebhookEvent, reason: Parameters<typeof metrics.webhookNotSent>[1], lastError: string) {
  await finish(ev, { status: "failed", lastError: lastError.slice(0, 300) });
  metrics.webhookNotSent(ev.type, reason);
}

export type DeliveryOutcome = "delivered" | "retry" | "failed" | "waiting";

/** One attempt at one event. Never throws. */
export async function deliver(ev: WebhookEvent): Promise<DeliveryOutcome> {
  try {
    const tooOld = Date.now() - ev.createdAt.getTime() > MAX_EVENT_AGE_MS;
    const ep = await getEndpoint(ev.merchantAddress);
    if (!ep) return (await giveUp(ev, "no_endpoint", "No webhook URL is set up anymore."), "failed");
    // Queued before the merchant unticked this event in Settings: don't send it.
    if (!wantsEvent(ep, ev.type))
      return (await giveUp(ev, "event_off", "You turned this event off in Settings, so it wasn't sent."), "failed");
    if (!ep.enabled) {
      if (tooOld) return (await giveUp(ev, "disabled_too_long", "Webhooks were turned off for too long."), "failed");
      const lastError = ep.disabledReason === "failing" ? "Webhooks were removed after repeated failures." : "Webhooks are turned off.";
      await finish(ev, { nextAttemptAt: new Date(Date.now() + DISABLED_RECHECK_MS), lastError });
      return "waiting";
    }
    const payload = await buildPayload(ev);
    if (!payload) return (await giveUp(ev, "invoice_gone", "The invoice no longer exists."), "failed");

    const body = JSON.stringify(payload);
    const attempt = ev.attempts + 1;
    const res = await safePost(ep.url, body, {
      "content-type": "application/json",
      "user-agent": USER_AGENT,
      "nimbill-signature": signatureHeader(activeSecrets(ep), body),
      "nimbill-event-id": ev.id,
      "nimbill-event-type": ev.type,
      "nimbill-delivery-attempt": String(attempt),
    });
    const ok = res.status !== null && res.status >= 200 && res.status < 300;
    // The endpoint's health (warning, then removal, after days of failures). Only answers from the
    // store's side count; our own errors land in the catch below and never do.
    // Never let this fail the event: it was already sent, and a throw here would send it again.
    await recordAttempt(ep.id, ok).catch((e) =>
      logger.warn("webhook health not recorded", { endpointId: ep.id, error: (e as Error).message }),
    );
    const log = { eventId: ev.id, type: ev.type, attempt, status: res.status, ms: res.ms };
    if (ok) {
      await finish(ev, { status: "delivered", attempts: attempt, lastStatus: res.status, lastError: null, deliveredAt: new Date() });
      logger.info("webhook delivered", log);
      metrics.webhookAttempt("delivered", ev.type, res.status, res.ms);
      return "delivered";
    }
    const lastError = (res.error ?? (res.body.trim() ? `HTTP ${res.status}: ${res.body.trim()}` : `HTTP ${res.status}`)).slice(0, 300);
    if (attempt >= MAX_ATTEMPTS || tooOld) {
      await finish(ev, { status: "failed", attempts: attempt, lastStatus: res.status, lastError });
      logger.warn("webhook failed for good", { ...log, error: lastError });
      metrics.webhookAttempt("failed", ev.type, res.status, res.ms);
      return "failed";
    }
    await finish(ev, {
      attempts: attempt,
      lastStatus: res.status,
      lastError,
      nextAttemptAt: new Date(Date.now() + RETRY_DELAYS_MS[attempt - 1]),
    });
    logger.info("webhook will be retried", { ...log, error: lastError });
    metrics.webhookAttempt("retry", ev.type, res.status, res.ms);
    return "retry";
  } catch (e) {
    // Our own problem (database, unreadable secret…): try again in a minute, without counting an attempt.
    reportProblem("webhook_delivery_error", "webhook delivery error", { eventId: ev.id }, { error: e });
    metrics.webhookNotSent(ev.type, "error");
    await finish(ev, { nextAttemptAt: new Date(Date.now() + 60_000) }).catch(() => {});
    return "retry";
  }
}

/** Events still waiting this long past their send time count as backlog: normally one is sent within seconds. */
const OVERDUE_AFTER_MS = 60_000;
let backlogReportedAt = -Infinity;

/**
 * How many events are overdue (pending, and due over a minute ago). Recorded as webhook.backlog at
 * most once a minute, from the deliver job: a number that keeps growing means stores aren't being told.
 */
export async function reportBacklog(now = Date.now()): Promise<number | null> {
  if (now - backlogReportedAt < 60_000) return null;
  backlogReportedAt = now;
  const db = await getDb();
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.webhookEvents)
    .where(and(eq(schema.webhookEvents.status, "pending"), lte(schema.webhookEvents.nextAttemptAt, new Date(now - OVERDUE_AFTER_MS))));
  const overdue = Number(row?.n ?? 0);
  metrics.webhookBacklog(overdue);
  return overdue;
}

/**
 * Is anything due? The worker asks this every 2 seconds and the answer is nearly always no, so it
 * reads one column of at most one row instead of claiming (which describes every column each time).
 */
async function anythingDue(): Promise<boolean> {
  const db = await getDb();
  const rows = await db
    .select({ one: sql`1` })
    .from(schema.webhookEvents)
    .where(and(eq(schema.webhookEvents.status, "pending"), lte(schema.webhookEvents.nextAttemptAt, sql`now()`)))
    .limit(1);
  return rows.length > 0;
}

/** Claim and send everything that is due. Returns how many events were tried. */
export async function deliverDue(limit = 20): Promise<number> {
  if (!(await anythingDue())) return 0;
  const events = await claimDue(limit);
  await Promise.all(events.map(deliver));
  return events.length;
}

// ---------- sweep ----------

/**
 * Queue "invoice.paid" / "invoice.expired" for signed invoices that are paid / expired but have no
 * event, in case writing it ever failed. Safe to run any time: unique(type, invoice_id, tx_hash)
 * keeps it to one per invoice. (invoice.payment_issue comes from the chain, so it has no sweep.)
 */
export async function sweepMissedEvents(): Promise<number> {
  const db = await getDb();
  const res = await db.execute(sql`
    INSERT INTO webhook_events (id, merchant_address, type, invoice_id)
    SELECT 'evt_' || substr(md5(random()::text || i.id), 1, 16), i.merchant_address, 'invoice.' || i.status, i.id
    FROM invoices i
    WHERE i.integration_id IS NOT NULL
      AND i.status IN ('paid', 'expired')
      AND NOT i.is_demo
      AND i.created_at > now() - interval '14 days'
      AND NOT EXISTS (SELECT 1 FROM webhook_events e WHERE e.type = 'invoice.' || i.status AND e.invoice_id = i.id)
      -- Only events the store chose in Settings → Webhooks.
      AND EXISTS (
        SELECT 1 FROM webhook_endpoints w
        WHERE w.merchant_address = i.merchant_address AND w.events @> jsonb_build_array('invoice.' || i.status)
      )
    ON CONFLICT DO NOTHING
  `);
  return (res as { affectedRows?: number; rowCount?: number }).affectedRows ?? (res as { rowCount?: number }).rowCount ?? 0;
}
