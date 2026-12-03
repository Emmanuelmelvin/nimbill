import "server-only";
import { and, desc, eq, gt, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { getAddress } from "viem";
import { getDb, schema } from "./db";
import type { Invoice, LineItem, PaymentIssueReason, Quote } from "./db/schema";
import { env } from "./env";
import { Errors } from "./errors";
import { notifyInvoicePaid } from "./notifications";
import { minutesBetween, track } from "./analytics";
import { nimbillNumber } from "./nimbill-number";
import { getRate } from "./rates";
import { LUNA_PER_NIM, USDT_DECIMALS } from "./currencies";
import { decodeData, nimiq, polygon, sameNimAddress, type NimTx } from "./clients";
import { PRICE_LOCK_GRACE_MS, PRICE_LOCK_MS, txHashUsed, uniqueUsdtAmount } from "./usdt-amounts";
import { recordInvoicePaid, recordPaymentIssue } from "./webhooks";
import { activateFundedCard, amountDue, kindOfGiftCardId, releaseCredit, settleCreditOnPaid, toCents } from "./gift-card-ledger";

export const QUOTE_TTL_MS = PRICE_LOCK_MS;
// A payment broadcast just before a quote expires still counts if it lands within this window.
const QUOTE_GRACE_MS = PRICE_LOCK_GRACE_MS;

const ID_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";
export function newId(len = 10): string {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => ID_ALPHABET[b % ID_ALPHABET.length]).join("");
}

/** The text attached to a NIM payment on-chain. Max 64 bytes. */
export const paymentMemo = (invoiceId: string) => `NimBill ${invoiceId}`;

export function computeTotal(items: LineItem[]): number {
  return Math.round(items.reduce((s, i) => s + i.quantity * i.unitPrice, 0) * 100) / 100;
}

// ---------- create / read ----------

export async function ensureMerchant(address: string) {
  const db = await getDb();
  const created = await db
    .insert(schema.merchants)
    .values({ address })
    .onConflictDoNothing()
    .returning({ address: schema.merchants.address });
  if (created.length) track("merchant_signed_up", address);
  const [m] = await db.select().from(schema.merchants).where(eq(schema.merchants.address, address));
  return m;
}

/** The merchant's next "INV-0001"-style number. */
async function nextInvoiceNumber(merchantAddress: string): Promise<string> {
  const db = await getDb();
  const [{ invoiceCounter }] = await db
    .update(schema.merchants)
    .set({ invoiceCounter: sql`${schema.merchants.invoiceCounter} + 1` })
    .where(eq(schema.merchants.address, merchantAddress))
    .returning({ invoiceCounter: schema.merchants.invoiceCounter });
  return `INV-${String(invoiceCounter).padStart(4, "0")}`;
}

/** A board invoice was just paid: give it the merchant's next number. */
async function assignBoardNumber(inv: Invoice): Promise<Invoice> {
  const db = await getDb();
  const [numbered] = await db
    .update(schema.invoices)
    .set({ number: await nextInvoiceNumber(inv.merchantAddress) })
    .where(eq(schema.invoices.id, inv.id))
    .returning();
  return numbered ?? inv;
}

export async function createInvoice(input: {
  merchantAddress: string;
  merchantName: string;
  merchantEvmAddress?: string | null;
  clientName: string;
  clientEmail?: string | null;
  payerEmail?: string | null;
  items: LineItem[];
  currency: string;
  note?: string | null;
  dueDate?: string | null;
  isDemo?: boolean;
  /** "board": made by a visitor on the merchant's board. Numbered when paid (see assignBoardNumber). */
  source?: "direct" | "board";
  productId?: string | null;
  /** "Pay with NimBill": set only for board invoices created by a signed store request. */
  integration?: {
    id: string;
    reference?: string | null;
    metadata?: Record<string, string> | null;
    returnUrl?: string | null;
    /** No price can be locked after this; then invoice.expired is sent (lib/webhook-watch.ts). */
    expiresAt?: Date | null;
  } | null;
  /** Set when this invoice was generated from a recurring schedule (`recurring_invoices.id`). */
  recurringId?: string | null;
}): Promise<Invoice> {
  const db = await getDb();
  await ensureMerchant(input.merchantAddress);
  const id = newId();
  const board = input.source === "board";
  const number = input.isDemo
    ? `DEMO-${newId(4).toUpperCase()}`
    : board
      ? nimbillNumber(id)
      : await nextInvoiceNumber(input.merchantAddress);
  const [inv] = await db
    .insert(schema.invoices)
    .values({
      id,
      number,
      source: board ? "board" : "direct",
      productId: input.productId ?? null,
      merchantAddress: input.merchantAddress,
      merchantName: input.merchantName,
      merchantEvmAddress: input.merchantEvmAddress ?? null,
      clientName: input.clientName,
      clientEmail: input.clientEmail || null,
      payerEmail: input.payerEmail || null,
      items: input.items,
      currency: input.currency,
      total: computeTotal(input.items).toFixed(2),
      note: input.note || null,
      dueDate: input.dueDate || null,
      isDemo: !!input.isDemo,
      integrationId: input.integration?.id ?? null,
      reference: input.integration?.reference ?? null,
      metadata: input.integration?.metadata ?? null,
      returnUrl: input.integration?.returnUrl ?? null,
      expiresAt: input.integration?.expiresAt ?? null,
      recurringId: input.recurringId ?? null,
    })
    .returning();
  if (!inv.isDemo)
    track("invoice_created", inv.merchantAddress, {
      kind: invoiceKind(inv),
      currency: inv.currency,
      item_count: inv.items.length,
      has_due_date: !!inv.dueDate,
    });
  return inv;
}

/** Where an invoice came from, for analytics: typed by the merchant, a board visitor, a store's API call, or a recurring schedule. */
export function invoiceKind(inv: Pick<Invoice, "recurringId" | "source" | "integrationId">): "direct" | "board" | "store" | "recurring" {
  if (inv.recurringId) return "recurring";
  if (inv.source === "board") return inv.integrationId ? "store" : "board";
  return "direct";
}

/** A payment was recorded by this caller (its markPaid won): count it in Sentry and send invoice_paid to PostHog. */
export function countPaid(inv: Invoice, asset: "NIM" | "USDT", via: "hash" | "recovery" | "swap") {
  if (inv.isDemo) return;
  track("invoice_paid", inv.merchantAddress, {
    asset,
    via,
    currency: inv.currency,
    kind: invoiceKind(inv),
    amount_usd: inv.paidUsd ? Number(inv.paidUsd) : null,
    minutes_to_pay: inv.paidAt ? minutesBetween(inv.createdAt, inv.paidAt) : null,
  });
}

export async function getInvoice(id: string): Promise<Invoice | null> {
  const db = await getDb();
  const [inv] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, id));
  return inv ?? null;
}

export async function listInvoices(merchantAddress: string): Promise<Invoice[]> {
  const db = await getDb();
  return db
    .select()
    .from(schema.invoices)
    .where(
      and(
        eq(schema.invoices.merchantAddress, merchantAddress),
        eq(schema.invoices.isDemo, false),
        // Unpaid board invoices were made by visitors and may never be paid: they live in Board → Orders.
        or(eq(schema.invoices.source, "direct"), eq(schema.invoices.status, "paid")),
      ),
    )
    .orderBy(desc(schema.invoices.createdAt))
    .limit(200);
}

export async function cancelInvoice(id: string, merchantAddress: string): Promise<boolean> {
  const db = await getDb();
  const rows = await db
    .update(schema.invoices)
    .set({ status: "cancelled" })
    .where(and(eq(schema.invoices.id, id), eq(schema.invoices.merchantAddress, merchantAddress), eq(schema.invoices.status, "unpaid")))
    .returning({ id: schema.invoices.id });
  // A gift card on it gets its money back.
  if (rows.length) await releaseCredit(id, "closed");
  return rows.length > 0;
}

/**
 * Record the first time the client opened an unpaid invoice. Only the first view sticks, so
 * repeat visits and races cost one no-op update at most. Returns the invoice as it is now.
 */
export async function markViewed(inv: Invoice): Promise<Invoice> {
  if (inv.viewedAt || inv.status !== "unpaid" || inv.isDemo) return inv;
  const db = await getDb();
  const [row] = await db
    .update(schema.invoices)
    .set({ viewedAt: new Date() })
    .where(and(eq(schema.invoices.id, inv.id), isNull(schema.invoices.viewedAt), eq(schema.invoices.status, "unpaid")))
    .returning();
  return row ?? inv;
}

// ---------- quotes (rate lock) ----------

/**
 * Lock a price for paying `inv` with `asset`. `tip` is what the client chose to add on top, in the
 * invoice currency: it is priced into the amount, so the tip reaches the merchant in the same
 * transaction, and is recorded on the invoice when that payment is verified.
 */
/** Past its expiry: no new price can be locked, even before the worker marks it "expired". */
export const isPastExpiry = (inv: Invoice, now = Date.now()) => !!inv.expiresAt && inv.expiresAt.getTime() <= now;

const EXPIRED_MESSAGE = "This invoice has expired, so it can't be paid now. Go back to the shop to start again.";

export async function createQuote(
  inv: Invoice,
  asset: "NIM" | "USDT",
  tip = 0,
  payerEmail?: string | null,
  /** How long the price holds. Payments from another chain (lib/payin) need longer than the usual 5 minutes. */
  ttlMs = QUOTE_TTL_MS,
): Promise<Quote> {
  if (inv.status === "expired" || (inv.status === "unpaid" && isPastExpiry(inv))) throw Errors.badRequest(EXPIRED_MESSAGE);
  if (inv.status !== "unpaid")
    throw Errors.badRequest(inv.status === "paid" ? "This invoice is already paid." : "This invoice was cancelled.");
  if (asset === "USDT" && !inv.merchantEvmAddress) throw Errors.badRequest("This merchant does not accept USDT yet.");
  // A gift card on the invoice already pays part of it: only the rest is priced.
  const due = Number(amountDue(inv));
  if (due <= 0) throw Errors.badRequest("The gift card on this invoice already covers all of it.");
  // Sample invoices show the basic flow; they take no tips.
  const tipFiat = inv.isDemo ? 0 : Math.max(0, Math.round(tip * 100) / 100);
  const rate = await getRate(asset, inv.currency);
  const coins = (due + tipFiat) / rate;
  // Round up to 0.01 of the coin so the merchant never receives less than the invoice total.
  const unit = asset === "NIM" ? LUNA_PER_NIM : 10 ** USDT_DECIMALS;
  const step = unit / 100;
  let amount = BigInt(Math.max(step, Math.ceil((coins * unit) / step) * step));
  // USDT transfers can't carry a reference, so the amount itself identifies the invoice.
  if (asset === "USDT") amount = await uniqueUsdtAmount(inv.merchantEvmAddress!, amount);
  // Kept on the quote only: the receipt goes to whoever locked the price that was actually paid,
  // not to the last person who opened the invoice and typed an email.
  const cleanPayerEmail = payerEmail?.trim() || null;
  const db = await getDb();
  const [q] = await db
    .insert(schema.quotes)
    .values({
      id: newId(12),
      invoiceId: inv.id,
      asset,
      amount: amount.toString(),
      rate: String(rate),
      tip: tipFiat.toFixed(2),
      payerEmail: cleanPayerEmail,
      credit: inv.creditApplied ?? "0",
      expiresAt: new Date(Date.now() + ttlMs),
    })
    .returning();
  return q;
}

export async function getQuoteById(id: string): Promise<Quote | null> {
  const db = await getDb();
  const [q] = await db.select().from(schema.quotes).where(eq(schema.quotes.id, id));
  return q ?? null;
}

/**
 * Count one requested receipt email for a paid invoice and record where it goes, or return null
 * once `max` have been sent. Counted before sending, in one conditional update, so parallel
 * requests can't get past the cap.
 */
export async function claimReceiptEmail(invoiceId: string, email: string, max: number): Promise<Invoice | null> {
  const db = await getDb();
  const [claimed] = await db
    .update(schema.invoices)
    .set({ payerEmail: email, receiptEmailsSent: sql`${schema.invoices.receiptEmailsSent} + 1` })
    .where(and(eq(schema.invoices.id, invoiceId), eq(schema.invoices.status, "paid"), lt(schema.invoices.receiptEmailsSent, max)))
    .returning();
  return claimed ?? null;
}

async function quotesFor(invoiceIds: string[]): Promise<Quote[]> {
  if (!invoiceIds.length) return [];
  const db = await getDb();
  return db.select().from(schema.quotes).where(inArray(schema.quotes.invoiceId, invoiceIds));
}

/**
 * A price locked while a gift card took `q.credit` off still pays the invoice only while at least that
 * much is taken off: otherwise removing the card after locking would leave part of the invoice unpaid.
 * (A card put on after the lock is fine: the payment covered more, and the difference goes back on
 * the card, see settleCreditOnPaid.)
 */
export const quoteFitsCredit = (q: Pick<Quote, "credit">, inv: Pick<Invoice, "creditApplied">) =>
  toCents(q.credit) <= toCents(inv.creditApplied);

/**
 * The quote this payment settles, sent before the lock (plus grace) expired.
 * NIM: largest quote the value covers (the memo already identifies the invoice).
 * USDT: the amount must match exactly, because the unique amount is what identifies the invoice.
 */
function matchQuote(
  quotes: Quote[],
  asset: "NIM" | "USDT",
  value: bigint,
  txTime: number,
  inv: Pick<Invoice, "creditApplied">,
): Quote | null {
  const ok = quotes
    .filter((q) => quoteFitsCredit(q, inv))
    .filter((q) => q.asset === asset && (asset === "USDT" ? value === BigInt(q.amount) : value >= BigInt(q.amount)))
    .filter((q) => txTime >= q.createdAt.getTime() - 60_000 && txTime <= q.expiresAt.getTime() + QUOTE_GRACE_MS);
  ok.sort((a, b) => Number(BigInt(b.amount) - BigInt(a.amount)));
  return ok[0] ?? null;
}

/** Dollar value of a payment at the current price, or null when prices are unavailable (backfilled later). */
async function usdValue(asset: "NIM" | "USDT", value: bigint): Promise<string | null> {
  try {
    const coins = Number(value) / (asset === "NIM" ? LUNA_PER_NIM : 10 ** USDT_DECIMALS);
    return (coins * (await getRate(asset, "USD"))).toFixed(6);
  } catch {
    return null;
  }
}

async function markPaid(
  inv: Invoice,
  q: Quote,
  txHash: string,
  from: string,
  paidAt: Date,
  value: bigint,
  payerEmail?: string | null,
): Promise<Invoice | null> {
  // Already counted as a tag transfer (or another invoice): it can't pay this invoice too.
  if (await txHashUsed(txHash)) return null;
  const db = await getDb();
  const paidUsd = await usdValue(q.asset, value);
  const resolvedPayerEmail = payerEmail?.trim() || q.payerEmail || inv.payerEmail || null;
  let updated: Invoice | undefined;
  try {
    [updated] = await db
      .update(schema.invoices)
      .set({
        status: "paid",
        paidAsset: q.asset,
        paidAmount: value.toString(),
        paidRate: q.rate,
        paidTxHash: txHash.toLowerCase(),
        paidFrom: from,
        paidAt,
        paidUsd,
        paidTip: Number(q.tip) > 0 ? q.tip : null,
        ...(resolvedPayerEmail ? { payerEmail: resolvedPayerEmail } : {}),
      })
      .where(
        and(
          eq(schema.invoices.id, inv.id),
          eq(schema.invoices.status, "unpaid"),
          isNull(schema.invoices.paidTxHash),
          // Checked again in the same update: a gift card removed a moment ago can't leave part of
          // the invoice unpaid (see quoteFitsCredit).
          sql`coalesce(${schema.invoices.creditApplied}, '0')::numeric >= ${q.credit}::numeric`,
        ),
      )
      .returning();
  } catch {
    // unique(paid_tx_hash): this transaction already paid another invoice
    return null;
  }
  // The update only matches while the invoice is still unpaid, so exactly one caller ever gets
  // a row back here, however often verify or recovery run.
  if (!updated) return null;
  return afterPaid(updated, q.credit);
}

/**
 * Everything that follows an invoice turning paid, run once by whoever made it paid (markPaid, or
 * lib/gift-cards.ts when a gift card covers all of it): the gift card on it is spent, a gift card it
 * bought is switched on, a board invoice gets its number, and the payment is announced (that only
 * schedules the email; it cannot throw or slow this down).
 */
export async function afterPaid(paid: Invoice, lockedCredit: string): Promise<Invoice> {
  let inv = await settleCreditOnPaid(paid, lockedCredit);
  if (!inv.isDemo) {
    const card = await activateFundedCard(inv);
    if (card) track("gift_card_activated", card.merchantAddress, { kind: card.kind, currency: card.currency });
  }
  if (inv.source === "board" && !inv.isDemo) inv = await assignBoardNumber(inv);
  notifyInvoicePaid(inv);
  // Store webhook ("Pay with NimBill"), for invoices a store created with a signed request. Queued
  // here, delivered by the webhook worker. Never throws, so it can't undo or fail the payment.
  await recordInvoicePaid(inv);
  return inv;
}

export type VerifyResult =
  { status: "paid"; invoice: Invoice } | { status: "pending"; message: string } | { status: "rejected"; message: string };

function nimTxMatches(inv: Invoice, tx: NimTx): boolean {
  return tx.executionResult && sameNimAddress(tx.to, inv.merchantAddress) && decodeData(tx.recipientData).trim() === paymentMemo(inv.id);
}

/**
 * Why a NIM transaction carrying this invoice's memo didn't pay it, or null when it did (or would:
 * an unpaid invoice it settles is marked paid by verify / reconcile, not reported). NIM only: the
 * memo proves which invoice the money was meant for. A USDT transfer has no memo, so one that
 * doesn't match a price lock can't be tied to an invoice.
 */
export function nimPaymentIssue(
  inv: Invoice,
  quotes: Quote[],
  tx: NimTx,
): { reason: PaymentIssueReason; lockedAmount: string | null } | null {
  if (!nimTxMatches(inv, tx)) return null;
  if (inv.paidTxHash && inv.paidTxHash === tx.hash.toLowerCase()) return null;
  if (inv.status === "paid") return { reason: "already_paid", lockedAmount: null };
  if (inv.status !== "unpaid") return { reason: "invoice_closed", lockedAmount: null };
  const value = BigInt(tx.value);
  const nim = quotes.filter((q) => q.invoiceId === inv.id && q.asset === "NIM");
  if (matchQuote(nim, "NIM", value, tx.timestamp, inv)) return null;
  // Sent while a price was locked, but less than it: report the latest lock it fell short of.
  const during = nim
    .filter((q) => tx.timestamp >= q.createdAt.getTime() - 60_000 && tx.timestamp <= q.expiresAt.getTime() + QUOTE_GRACE_MS)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return during.length
    ? { reason: "amount_too_low", lockedAmount: during[0].amount }
    : { reason: "price_lock_expired", lockedAmount: null };
}

/** Queue invoice.payment_issue for `tx` if it is one (store invoices only; see recordPaymentIssue). */
async function reportNimIssue(inv: Invoice, quotes: Quote[], tx: NimTx): Promise<boolean> {
  if (!inv.integrationId || inv.isDemo) return false;
  const issue = nimPaymentIssue(inv, quotes, tx);
  if (!issue) return false;
  await recordPaymentIssue(inv, {
    reason: issue.reason,
    asset: "NIM",
    amount: String(tx.value),
    lockedAmount: issue.lockedAmount,
    txHash: tx.hash.toLowerCase(),
    from: tx.from,
    sentAt: new Date(tx.timestamp).toISOString(),
  });
  return true;
}

/**
 * Look through the merchant's recent NIM transactions for ones carrying these store invoices'
 * memos that didn't pay them, and queue invoice.payment_issue for each (once per transaction).
 * Run by the worker after reconcileMerchant, so payments that do settle an invoice are already
 * marked paid. Throws when the chain can't be read, so the caller can try again.
 */
export async function scanNimPaymentIssues(merchantAddress: string, invoiceIds: string[]): Promise<number> {
  if (!invoiceIds.length) return 0;
  const db = await getDb();
  const invs = await db
    .select()
    .from(schema.invoices)
    .where(and(eq(schema.invoices.merchantAddress, merchantAddress), inArray(schema.invoices.id, invoiceIds)));
  const signed = invs.filter((i) => i.integrationId && !i.isDemo);
  if (!signed.length) return 0;
  const quotes = await quotesFor(signed.map((i) => i.id));
  const txs = await nimiq.getTransactionsByAddress(merchantAddress, 100);
  let found = 0;
  for (const inv of signed) for (const tx of txs) if (await reportNimIssue(inv, quotes, tx)) found++;
  return found;
}

/** Verify a specific transaction hash the payer's wallet returned. */
export async function verifyPayment(
  inv: Invoice,
  asset: "NIM" | "USDT",
  txHash: string,
  payerEmail?: string | null,
): Promise<VerifyResult> {
  if (inv.status === "paid") return { status: "paid", invoice: inv };
  const closed =
    inv.status === "cancelled"
      ? "This invoice was cancelled."
      : inv.status === "expired"
        ? "This invoice expired before it was paid."
        : null;
  if (closed && asset !== "NIM") return { status: "rejected", message: closed };
  const quotes = await quotesFor([inv.id]);

  if (asset === "NIM") {
    if (!/^[0-9a-f]{64}$/i.test(txHash)) return { status: "rejected", message: closed ?? "Invalid transaction hash." };
    const tx = await nimiq.getTransaction(txHash.toLowerCase());
    if (closed) {
      // NIM sent to a closed invoice still reached the merchant: tell the store, so it can sort it out.
      if (tx) await reportNimIssue(inv, quotes, tx);
      return { status: "rejected", message: closed };
    }
    if (!tx) return { status: "pending", message: "Waiting for the transaction to be included in a block…" };
    if (!tx.executionResult) return { status: "rejected", message: "The transaction failed on-chain." };
    if (!nimTxMatches(inv, tx)) return { status: "rejected", message: "This transaction does not pay this invoice." };
    const q = matchQuote(quotes, "NIM", BigInt(tx.value), tx.timestamp, inv);
    if (!q) {
      await reportNimIssue(inv, quotes, tx);
      return { status: "rejected", message: "The amount paid is lower than the locked price, or the price lock expired." };
    }
    const updated = await markPaid(inv, q, tx.hash, tx.from, new Date(tx.timestamp), BigInt(tx.value), payerEmail);
    if (updated) {
      countPaid(updated, "NIM", "hash");
      return { status: "paid", invoice: updated };
    }
    const fresh = await getInvoice(inv.id);
    return fresh?.status === "paid"
      ? { status: "paid", invoice: fresh }
      : { status: "rejected", message: "This transaction was already used." };
  }

  if (!/^0x[0-9a-f]{64}$/i.test(txHash)) return { status: "rejected", message: "Invalid transaction hash." };
  if (!inv.merchantEvmAddress) return { status: "rejected", message: "This merchant does not accept USDT." };
  const tx = await polygon.getUsdtTransfers(txHash);
  if (tx.status === "pending") return { status: "pending", message: "Waiting for Polygon to confirm the transaction…" };
  if (tx.status === "reverted") return { status: "rejected", message: "This USDT transaction failed on-chain." };
  const merchant = getAddress(inv.merchantEvmAddress);
  const t = tx.transfers.find((x) => getAddress(x.to) === merchant);
  if (!t) return { status: "rejected", message: "This transaction does not send USDT to the merchant." };
  if (!t.confirmed) return { status: "pending", message: "Confirming on Polygon…" };
  const q = matchQuote(quotes, "USDT", t.value, t.timestamp, inv);
  if (!q)
    return { status: "rejected", message: "The amount paid doesn't match the locked price for this invoice, or the price lock expired." };
  const updated = await markPaid(inv, q, txHash, t.from, new Date(t.timestamp), t.value, payerEmail);
  if (updated) {
    countPaid(updated, "USDT", "hash");
    return { status: "paid", invoice: updated };
  }
  const fresh = await getInvoice(inv.id);
  return fresh?.status === "paid"
    ? { status: "paid", invoice: fresh }
    : { status: "rejected", message: "This transaction was already used." };
}

/**
 * Settle an invoice with the Polygon USDT transfer a swap made for `q` ("Pay from another chain",
 * lib/payin). The swap service names the transaction; this reads it on Polygon and only accepts a
 * transfer to the merchant's address of at least the locked price before its unique cents tag
 * (see usdt-amounts.ts), made after the price was locked. The payment is tied to this quote by the swap
 * itself, so the tag doesn't need to match to the last unit.
 */
export async function settleSwapPayment(inv: Invoice, q: Quote, txHash: string): Promise<VerifyResult> {
  if (inv.status === "paid") return { status: "paid", invoice: inv };
  if (inv.status !== "unpaid") return { status: "rejected", message: "This invoice was closed before the payment arrived." };
  if (q.invoiceId !== inv.id || q.asset !== "USDT") return { status: "rejected", message: "This payment is for another invoice." };
  if (!quoteFitsCredit(q, inv))
    return {
      status: "rejected",
      message: "The gift card was taken off this invoice after the price was locked, so this payment covers too little.",
    };
  if (!/^0x[0-9a-f]{64}$/i.test(txHash)) return { status: "rejected", message: "Invalid transaction hash." };
  if (!inv.merchantEvmAddress) return { status: "rejected", message: "This merchant does not accept USDT." };
  const tx = await polygon.getUsdtTransfers(txHash);
  if (tx.status === "pending") return { status: "pending", message: "Waiting for Polygon to confirm the payment…" };
  if (tx.status === "reverted") return { status: "rejected", message: "The payment to the merchant failed on Polygon." };
  const merchant = getAddress(inv.merchantEvmAddress);
  const priceUnits = BigInt(q.amount) - (BigInt(q.amount) % BigInt(10 ** (USDT_DECIMALS - 2)));
  const t = tx.transfers.find((x) => getAddress(x.to) === merchant && x.value >= priceUnits);
  if (!t) return { status: "rejected", message: "This transaction doesn't pay the merchant the invoice amount." };
  if (!t.confirmed) return { status: "pending", message: "Confirming on Polygon…" };
  // No upper time limit: 1Click still swaps a deposit that came in late (up to 72 h), and the swap
  // ties it to this invoice, so the merchant's money counts. It can't be from before the lock.
  if (t.timestamp < q.createdAt.getTime() - 60_000) return { status: "rejected", message: "This payment is older than the price lock." };
  const updated = await markPaid(inv, q, txHash, t.from, new Date(t.timestamp), t.value);
  if (updated) {
    countPaid(updated, "USDT", "swap");
    return { status: "paid", invoice: updated };
  }
  const fresh = await getInvoice(inv.id);
  return fresh?.status === "paid"
    ? { status: "paid", invoice: fresh }
    : { status: "rejected", message: "This transaction was already used." };
}

/**
 * Find payments for unpaid invoices that we never got a transaction hash for: the payer closed
 * the app too early, or paid NIM from another wallet via the payment link / QR.
 * NIM: scan the merchant's recent transactions for the invoice memo.
 * USDT: scan Polygon for transfers to the merchant during each price lock, matched by exact amount.
 * `strict`: throw when a chain can't be read, instead of leaving it to the next try (used before an
 * invoice is expired, so an RPC outage can never expire an invoice that was paid).
 */
export async function reconcileMerchant(
  merchantAddress: string,
  onlyInvoiceIds?: string[],
  opts: { strict?: boolean } = {},
): Promise<number> {
  const db = await getDb();
  const since = new Date(Date.now() - 7 * 24 * 3600 * 1000);
  const conds = [
    eq(schema.invoices.merchantAddress, merchantAddress),
    eq(schema.invoices.status, "unpaid"),
    gt(schema.invoices.createdAt, since),
  ];
  if (onlyInvoiceIds?.length) conds.push(inArray(schema.invoices.id, onlyInvoiceIds));
  const unpaid = await db
    .select()
    .from(schema.invoices)
    .where(and(...conds));
  if (!unpaid.length) return 0;
  const quotes = await quotesFor(unpaid.map((i) => i.id));
  const paid = new Set<string>();
  if (quotes.some((q) => q.asset === "NIM")) await reconcileNim(merchantAddress, unpaid, quotes, paid, !!opts.strict);
  const stillUnpaid = unpaid.filter((i) => !paid.has(i.id));
  if (quotes.some((q) => q.asset === "USDT" && !paid.has(q.invoiceId))) await reconcileUsdt(stillUnpaid, quotes, paid, !!opts.strict);
  return paid.size;
}

async function reconcileNim(merchantAddress: string, unpaid: Invoice[], quotes: Quote[], paid: Set<string>, strict: boolean) {
  let txs: NimTx[];
  try {
    txs = await nimiq.getTransactionsByAddress(merchantAddress, 100);
  } catch (e) {
    if (strict) throw e;
    return;
  }
  for (const inv of unpaid) {
    const invQuotes = quotes.filter((q) => q.invoiceId === inv.id);
    for (const tx of txs) {
      if (!nimTxMatches(inv, tx)) continue;
      const q = matchQuote(invQuotes, "NIM", BigInt(tx.value), tx.timestamp, inv);
      const updated = q ? await markPaid(inv, q, tx.hash, tx.from, new Date(tx.timestamp), BigInt(tx.value)) : null;
      if (updated) {
        paid.add(inv.id);
        countPaid(updated, "NIM", "recovery");
        break;
      }
    }
  }
}

const MAX_USDT_QUOTES_SCANNED = 30;

async function reconcileUsdt(unpaid: Invoice[], quotes: Quote[], paid: Set<string>, strict: boolean) {
  const byId = new Map(unpaid.map((i) => [i.id, i]));
  // Most recent price locks first; each one is a ~9-minute window to search.
  const usdtQuotes = quotes
    .filter((q) => q.asset === "USDT" && byId.get(q.invoiceId)?.merchantEvmAddress)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, MAX_USDT_QUOTES_SCANNED);

  // Invoices keep the Polygon address they were created with, so group by it.
  const groups = new Map<string, Quote[]>();
  for (const q of usdtQuotes) {
    const addr = byId.get(q.invoiceId)!.merchantEvmAddress!.toLowerCase();
    groups.set(addr, [...(groups.get(addr) ?? []), q]);
  }

  for (const [addr, qs] of groups) {
    const now = Date.now();
    const windows = qs.map((q) => ({
      fromMs: q.createdAt.getTime() - 60_000,
      toMs: Math.min(now, q.expiresAt.getTime() + QUOTE_GRACE_MS),
    }));
    let transfers;
    try {
      transfers = await polygon.getUsdtTransfersTo(addr, windows);
    } catch (e) {
      if (strict) throw e;
      continue; // RPC hiccup: the next page load tries again
    }
    for (const t of transfers) {
      if (!t.confirmed) continue; // picked up once it has enough confirmations
      // Exact amount + time window. Pay only when it points to exactly one invoice.
      const hits = [...new Set(qs.map((q) => q.invoiceId))]
        .map((id) => ({
          inv: byId.get(id)!,
          q: matchQuote(
            qs.filter((q) => q.invoiceId === id),
            "USDT",
            t.value,
            t.timestamp,
            byId.get(id)!,
          ),
        }))
        .filter((h): h is { inv: Invoice; q: Quote } => !!h.q && !paid.has(h.inv.id));
      if (hits.length !== 1) continue;
      const { inv, q } = hits[0];
      const updated = await markPaid(inv, q, t.hash, t.from, new Date(t.timestamp), t.value);
      if (updated) {
        paid.add(inv.id);
        countPaid(updated, "USDT", "recovery");
      }
    }
  }
}

// ---------- public shape ----------

/** What anyone with the link may see. */
export function publicInvoice(inv: Invoice) {
  return {
    id: inv.id,
    number: inv.number,
    nimbillNumber: nimbillNumber(inv.id),
    merchantAddress: inv.merchantAddress,
    merchantName: inv.merchantName,
    acceptsUsdt: !!inv.merchantEvmAddress,
    /** "Pay from another chain" (lib/payin): USDT/USDC from Tron, BNB Chain, Solana… arriving as USDT on Polygon. */
    payFromOtherChains: env.PAYIN_LIVE === "true" && !!inv.merchantEvmAddress && !inv.isDemo,
    merchantEvmAddress: inv.merchantEvmAddress,
    clientName: inv.clientName,
    items: inv.items,
    currency: inv.currency,
    total: inv.total,
    note: inv.note,
    dueDate: inv.dueDate,
    status: inv.status,
    isDemo: inv.isDemo,
    createdAt: inv.createdAt.toISOString(),
    // Where the payer goes back to after paying ("Pay with NimBill"). Only ever set by a signed
    // store request, on the store's saved address. `reference` and `metadata` stay private.
    returnUrl: inv.returnUrl,
    /** Store invoices: the last moment a price can be locked. Null = doesn't expire. */
    expiresAt: inv.expiresAt?.toISOString() ?? null,
    recurringId: inv.recurringId,
    /**
     * Gift cards or prepaid balances taking `amount` off the total, together. `kind`: the first one's.
     * `count`: how many cards. Null = none.
     */
    credit:
      inv.giftCardId && inv.creditApplied
        ? { amount: inv.creditApplied, kind: kindOfGiftCardId(inv.giftCardId), count: inv.giftCardCount ?? 1 }
        : null,
    /** What is left to pay after the gift card, in `currency`. "0.00" once paid. */
    amountDue: inv.status === "paid" ? "0.00" : amountDue(inv),
    /** When it was paid, also for one a gift card paid in full (where `payment` is null). */
    paidAt: inv.paidAt?.toISOString() ?? null,
    memo: paymentMemo(inv.id),
    // Null for an invoice a gift card paid in full: no coin moved, so there's no transaction.
    payment:
      inv.status === "paid" && inv.paidAsset
        ? {
            asset: inv.paidAsset!,
            amount: inv.paidAmount!,
            rate: inv.paidRate!,
            txHash: inv.paidTxHash!,
            from: inv.paidFrom!,
            paidAt: inv.paidAt!.toISOString(),
            /** The client's tip in the invoice currency, included in `amount`. Null when there was none. */
            tip: inv.paidTip,
          }
        : null,
  };
}
export type PublicInvoice = ReturnType<typeof publicInvoice>;

export async function getStats() {
  const db = await getDb();
  const rows = await db
    .select({
      isDemo: schema.invoices.isDemo,
      asset: schema.invoices.paidAsset,
      count: sql<number>`count(*)::int`,
      merchants: sql<number>`count(distinct ${schema.invoices.merchantAddress})::int`,
      amount: sql<string>`coalesce(sum((${schema.invoices.paidAmount})::numeric), 0)::text`,
    })
    .from(schema.invoices)
    // On-chain payments only: an invoice a gift card paid in full moved no coins.
    .where(and(eq(schema.invoices.status, "paid"), isNotNull(schema.invoices.paidAsset)))
    .groupBy(schema.invoices.isDemo, schema.invoices.paidAsset);
  const [{ created }] = await db
    .select({ created: sql<number>`count(*)::int` })
    .from(schema.invoices)
    .where(eq(schema.invoices.isDemo, false));
  const recent = await db
    .select({
      number: schema.invoices.number,
      currency: schema.invoices.currency,
      total: schema.invoices.total,
      asset: schema.invoices.paidAsset,
      amount: schema.invoices.paidAmount,
      txHash: schema.invoices.paidTxHash,
      paidAt: schema.invoices.paidAt,
      isDemo: schema.invoices.isDemo,
    })
    .from(schema.invoices)
    .where(and(eq(schema.invoices.status, "paid"), isNotNull(schema.invoices.paidAsset)))
    .orderBy(desc(schema.invoices.paidAt))
    .limit(20);
  return { groups: rows, invoicesCreated: created, recent };
}
