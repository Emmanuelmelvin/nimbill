import "server-only";
import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import { and, asc, desc, eq, isNull, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { getDb, schema } from "./db";
import type { Invoice, LineItem, RecurringInterval, RecurringInvoice, RecurringStatus } from "./db/schema";
import { env } from "./env";
import { Errors } from "./errors";
import { applyPrepaidIfAny } from "./gift-cards";
import { computeTotal, createInvoice, newId } from "./invoices";
import { notifyRecurringInvoiceIssued, notifyRecurringUnsubscribed } from "./notifications";
import { reportProblem } from "./observability";
import { track } from "./analytics";

function unsubscribeKey(): Uint8Array {
  return utf8ToBytes(env.SESSION_SECRET || "nimbill-dev-recurring-unsubscribe-secret");
}

/** Deterministic 32-hex-char HMAC token authorizing the client to unsubscribe from `recurringId`. */
export function recurringUnsubscribeToken(recurringId: string): string {
  return bytesToHex(hmac(sha256, unsubscribeKey(), utf8ToBytes(`recurring-unsubscribe:${recurringId}`))).slice(0, 32);
}

export function verifyUnsubscribeToken(recurringId: string, token: string): boolean {
  const expected = recurringUnsubscribeToken(recurringId);
  if (token.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ token.charCodeAt(i);
  return diff === 0;
}

export function recurringUnsubscribePath(recurringId: string): string {
  return `/r/${recurringId}/unsubscribe?token=${recurringUnsubscribeToken(recurringId)}`;
}

/** Today's YYYY-MM-DD in UTC. */
export function todayDate(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function parseIsoDate(s: string): { y: number; m: number; d: number } {
  const [y, m, d] = s.split("-").map(Number);
  return { y, m, d };
}

function formatIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Add `days` to a YYYY-MM-DD date string. */
export function addDaysToDate(dateStr: string, days: number): string {
  const { y, m, d } = parseIsoDate(dateStr);
  return formatIsoDate(new Date(Date.UTC(y, m - 1, d + days)));
}

/** Day of the month (1-31) of a YYYY-MM-DD date. */
export function dayOfMonth(dateStr: string): number {
  return parseIsoDate(dateStr).d;
}

/**
 * Advance a YYYY-MM-DD date by one `interval`. Month-based intervals land on `anchorDay` (the
 * schedule's day of the month, default: the day of `dateStr`), clamped to the last day of short
 * months: with anchor 31, 2026-01-31 → 02-28 → 03-31 → 04-30, never drifting to the 28th for good.
 */
export function addInterval(dateStr: string, interval: RecurringInterval, anchorDay?: number | null): string {
  const { y, m, d } = parseIsoDate(dateStr);
  if (interval === "once") throw new Error("A scheduled invoice runs once and has no next date.");
  if (interval === "weekly") return addDaysToDate(dateStr, 7);
  if (interval === "biweekly") return addDaysToDate(dateStr, 14);
  const monthsToAdd = interval === "monthly" ? 1 : interval === "quarterly" ? 3 : 12;
  const targetMonthIndex = m - 1 + monthsToAdd;
  const targetYear = y + Math.floor(targetMonthIndex / 12);
  const targetMonth = ((targetMonthIndex % 12) + 12) % 12;
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const day = anchorDay && anchorDay >= 1 && anchorDay <= 31 ? anchorDay : d;
  return formatIsoDate(new Date(Date.UTC(targetYear, targetMonth, Math.min(day, daysInTargetMonth))));
}

/** Advance `dateStr` by `interval` (on `anchorDay`) until it is strictly after `afterDate`. */
export function nextFutureDate(dateStr: string, interval: RecurringInterval, afterDate: string, anchorDay?: number | null): string {
  let next = addInterval(dateStr, interval, anchorDay);
  let guard = 0;
  while (next <= afterDate && guard++ < 500) {
    next = addInterval(next, interval, anchorDay);
  }
  return next;
}

export async function createRecurringInvoice(input: {
  merchantAddress: string;
  merchantName: string;
  merchantEvmAddress?: string | null;
  clientName: string;
  clientEmail?: string | null;
  items: LineItem[];
  currency: string;
  note?: string | null;
  interval: RecurringInterval;
  dueDays: number;
  startDate?: string | null;
}): Promise<{ recurring: RecurringInvoice; invoice: Invoice | null }> {
  const db = await getDb();
  const today = todayDate();
  const start = input.startDate && input.startDate >= today ? input.startDate : today;
  const issueImmediately = start <= today;
  const id = `rec_${newId(10)}`;
  const anchorDay = dayOfMonth(start);
  const nextRunDate = issueImmediately ? addInterval(start, input.interval, anchorDay) : start;

  let firstInvoice: Invoice | null = null;
  if (issueImmediately) {
    firstInvoice = await createInvoice({
      merchantAddress: input.merchantAddress,
      merchantName: input.merchantName,
      merchantEvmAddress: input.merchantEvmAddress ?? null,
      clientName: input.clientName,
      clientEmail: input.clientEmail || null,
      items: input.items,
      currency: input.currency,
      note: input.note || null,
      dueDate: addDaysToDate(today, input.dueDays),
      recurringId: id,
    });
    // A prepaid balance with this client pays it first.
    firstInvoice = await applyPrepaidIfAny(firstInvoice);
  }

  const [rec] = await db
    .insert(schema.recurringInvoices)
    .values({
      id,
      merchantAddress: input.merchantAddress,
      merchantName: input.merchantName,
      merchantEvmAddress: input.merchantEvmAddress ?? null,
      clientName: input.clientName,
      clientEmail: input.clientEmail || null,
      items: input.items,
      currency: input.currency,
      total: computeTotal(input.items).toFixed(2),
      note: input.note || null,
      interval: input.interval,
      dueDays: input.dueDays,
      nextRunDate,
      anchorDay,
      lastRunDate: issueImmediately ? today : null,
      lastInvoiceId: firstInvoice?.id ?? null,
      generatedCount: issueImmediately ? 1 : 0,
      status: "active",
    })
    .returning();

  if (firstInvoice) {
    // The merchant just created this schedule in the UI, so only email the client on the immediate
    // first cycle; later background cycles email both the client and the merchant.
    notifyRecurringInvoiceIssued(firstInvoice, rec, { notifyMerchant: false });
  }
  track("recurring_invoice_started", rec.merchantAddress, {
    currency: rec.currency,
    interval: rec.interval,
    item_count: rec.items.length,
    starts_now: !!firstInvoice,
  });

  return { recurring: rec, invoice: firstInvoice };
}

/**
 * Schedule a one-off invoice: nothing is created now. On `sendOn` the worker (or the merchant's
 * "Send now") creates the invoice and emails it to the client, then the schedule is marked "sent".
 * The invoice gets its number when it is created, so numbers stay in the order invoices go out.
 */
export async function createScheduledInvoice(input: {
  merchantAddress: string;
  merchantName: string;
  merchantEvmAddress?: string | null;
  clientName: string;
  clientEmail: string;
  items: LineItem[];
  currency: string;
  note?: string | null;
  sendOn: string;
  dueDate?: string | null;
}): Promise<RecurringInvoice> {
  const today = todayDate();
  if (input.sendOn <= today) throw Errors.validation("Pick a later day to schedule this invoice, or create it now.");
  if (input.dueDate && input.dueDate < input.sendOn) throw Errors.validation("Pick a due date on or after the day the invoice is sent.");
  const db = await getDb();
  const [rec] = await db
    .insert(schema.recurringInvoices)
    .values({
      id: `rec_${newId(10)}`,
      merchantAddress: input.merchantAddress,
      merchantName: input.merchantName,
      merchantEvmAddress: input.merchantEvmAddress ?? null,
      clientName: input.clientName,
      clientEmail: input.clientEmail,
      items: input.items,
      currency: input.currency,
      total: computeTotal(input.items).toFixed(2),
      note: input.note || null,
      interval: "once",
      dueDays: 0,
      dueDate: input.dueDate || null,
      nextRunDate: input.sendOn,
      status: "active",
    })
    .returning();
  track("invoice_scheduled", rec.merchantAddress, { currency: rec.currency, item_count: rec.items.length, has_due_date: !!rec.dueDate });
  return rec;
}

export async function listRecurringInvoices(merchantAddress: string): Promise<RecurringInvoice[]> {
  const db = await getDb();
  return db
    .select()
    .from(schema.recurringInvoices)
    .where(
      and(
        eq(schema.recurringInvoices.merchantAddress, merchantAddress),
        // A scheduled invoice that went out is an ordinary invoice now; one cancelled is gone.
        or(ne(schema.recurringInvoices.interval, "once"), eq(schema.recurringInvoices.status, "active")),
      ),
    )
    .orderBy(desc(schema.recurringInvoices.createdAt))
    .limit(100);
}

/** Ids of the merchant's scheduled one-offs (sent or not), to tell their invoices apart from recurring ones. */
export async function listOnceScheduleIds(merchantAddress: string): Promise<Set<string>> {
  const db = await getDb();
  const rows = await db
    .select({ id: schema.recurringInvoices.id })
    .from(schema.recurringInvoices)
    .where(and(eq(schema.recurringInvoices.merchantAddress, merchantAddress), eq(schema.recurringInvoices.interval, "once")));
  return new Set(rows.map((r) => r.id));
}

export async function getRecurringInvoice(id: string): Promise<RecurringInvoice | null> {
  const db = await getDb();
  const [rec] = await db.select().from(schema.recurringInvoices).where(eq(schema.recurringInvoices.id, id));
  return rec ?? null;
}

/**
 * Spawn one invoice for `rec` using the merchant's latest profile (name and Polygon wallet).
 */
async function spawnInvoiceForSchedule(rec: RecurringInvoice, issueDate: string): Promise<Invoice> {
  const db = await getDb();
  const [merchant] = await db.select().from(schema.merchants).where(eq(schema.merchants.address, rec.merchantAddress));
  const inv = await createInvoice({
    merchantAddress: rec.merchantAddress,
    merchantName: merchant?.name || rec.merchantName,
    merchantEvmAddress: merchant ? merchant.evmAddress : rec.merchantEvmAddress,
    clientName: rec.clientName,
    clientEmail: rec.clientEmail,
    items: rec.items,
    currency: rec.currency,
    note: rec.note,
    dueDate: rec.interval === "once" ? rec.dueDate : addDaysToDate(issueDate, rec.dueDays),
    recurringId: rec.id,
  });
  // A prepaid balance with this client pays it first.
  return applyPrepaidIfAny(inv);
}

/**
 * Give a claimed cycle back after its invoice could not be created, so the next run retries it
 * instead of silently skipping a billing period. Only applies while nobody has moved the schedule
 * since our claim. (The app uses no interactive transactions, so it works on every driver, hence this compensation.)
 */
async function releaseClaim(rec: RecurringInvoice, claimedNextRunDate: string): Promise<void> {
  const db = await getDb();
  try {
    if (rec.interval === "once") {
      // A scheduled invoice was claimed by marking it "sent": give it back while no invoice exists.
      await db
        .update(schema.recurringInvoices)
        .set({ status: "active", lastRunDate: rec.lastRunDate, updatedAt: new Date() })
        .where(
          and(
            eq(schema.recurringInvoices.id, rec.id),
            eq(schema.recurringInvoices.status, "sent"),
            isNull(schema.recurringInvoices.lastInvoiceId),
          ),
        );
      return;
    }
    await db
      .update(schema.recurringInvoices)
      .set({ nextRunDate: rec.nextRunDate, lastRunDate: rec.lastRunDate, updatedAt: new Date() })
      .where(and(eq(schema.recurringInvoices.id, rec.id), eq(schema.recurringInvoices.nextRunDate, claimedNextRunDate)));
  } catch (e) {
    reportProblem(
      "recurring_claim_release_failed",
      "recurring claim release failed: this cycle was skipped",
      { recurringId: rec.id, cycle: rec.nextRunDate },
      { subject: rec.id, error: e },
    );
  }
}

/**
 * Claim the cycle that is due on `rec` (as last read), so concurrent workers and requests never
 * create two invoices for it. A repeating schedule moves on to `nextRunDate`; a scheduled one-off is
 * marked "sent". Returns null when something else changed the schedule first.
 */
async function claimCycle(rec: RecurringInvoice, today: string, nextRunDate: string, statusCond: SQL): Promise<RecurringInvoice | null> {
  const db = await getDb();
  const [claimed] = await db
    .update(schema.recurringInvoices)
    .set(
      rec.interval === "once"
        ? { status: "sent", lastRunDate: today, updatedAt: new Date() }
        : { nextRunDate, lastRunDate: today, updatedAt: new Date() },
    )
    .where(and(eq(schema.recurringInvoices.id, rec.id), statusCond, eq(schema.recurringInvoices.nextRunDate, rec.nextRunDate)))
    .returning();
  return claimed ?? null;
}

/**
 * Find active recurring schedules whose `nextRunDate <= today`, claim each one atomically, and
 * generate its next invoice. Safe to call from both the background worker and GET /api/invoices.
 *
 * Catch-up is deliberate: if several cycles were missed (the worker was down), one invoice is
 * issued, dated today, and the schedule jumps to its next future date. Clients never get a burst of
 * back-dated invoices. A schedule whose invoice fails to generate is retried on the next run and
 * never stops the others.
 */
export async function advanceDueRecurring(merchantAddress?: string): Promise<number> {
  const db = await getDb();
  const today = todayDate();
  const conds = [eq(schema.recurringInvoices.status, "active"), lte(schema.recurringInvoices.nextRunDate, today)];
  if (merchantAddress) conds.push(eq(schema.recurringInvoices.merchantAddress, merchantAddress));

  const due = await db
    .select()
    .from(schema.recurringInvoices)
    .where(and(...conds))
    .orderBy(asc(schema.recurringInvoices.nextRunDate))
    .limit(50);

  let issued = 0;
  for (const rec of due) {
    const nextRunDate = rec.interval === "once" ? rec.nextRunDate : nextFutureDate(rec.nextRunDate, rec.interval, today, rec.anchorDay);
    const claimed = await claimCycle(rec, today, nextRunDate, eq(schema.recurringInvoices.status, "active"));
    if (!claimed) continue;

    let inv: Invoice;
    try {
      inv = await spawnInvoiceForSchedule(claimed, today);
    } catch (e) {
      reportProblem(
        "recurring_generation_failed",
        "recurring invoice generation failed; will retry next run",
        { recurringId: rec.id, cycle: rec.nextRunDate },
        { subject: rec.id, error: e },
      );
      await releaseClaim(rec, nextRunDate);
      continue;
    }
    const [updated] = await db
      .update(schema.recurringInvoices)
      .set({
        lastInvoiceId: inv.id,
        generatedCount: sql`${schema.recurringInvoices.generatedCount} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(schema.recurringInvoices.id, rec.id))
      .returning();

    notifyRecurringInvoiceIssued(inv, updated ?? claimed, { notifyMerchant: true });
    issued += 1;
  }
  return issued;
}

/**
 * Pause, resume, cancel, or immediately issue the next invoice for a recurring schedule.
 */
export async function updateRecurringSchedule(
  id: string,
  merchantAddress: string,
  action: "pause" | "resume" | "cancel" | "issue_now" | "reschedule",
  sendOn?: string,
): Promise<{ recurring: RecurringInvoice; invoice?: Invoice }> {
  const db = await getDb();
  const [rec] = await db
    .select()
    .from(schema.recurringInvoices)
    .where(and(eq(schema.recurringInvoices.id, id), eq(schema.recurringInvoices.merchantAddress, merchantAddress)));
  if (!rec) throw Errors.notFound("Recurring schedule not found.");
  const once = rec.interval === "once";
  if (rec.status === "cancelled") {
    throw Errors.badRequest(once ? "This scheduled invoice was cancelled." : "This recurring schedule was cancelled.");
  }
  if (rec.status === "sent") throw Errors.badRequest("This scheduled invoice was already sent.");
  if (once && (action === "pause" || action === "resume")) {
    throw Errors.badRequest("A scheduled invoice can't be paused. Change its date or cancel it instead.");
  }

  const today = todayDate();

  if (action === "reschedule") {
    if (!sendOn || sendOn <= today) throw Errors.validation("Pick a later day, or send it now.");
    if (once && rec.dueDate && sendOn > rec.dueDate) {
      throw Errors.validation(`Pick a day on or before the due date (${rec.dueDate}).`);
    }
    const [updated] = await db
      .update(schema.recurringInvoices)
      // A repeating schedule bills on the new day of the month from then on.
      .set({ nextRunDate: sendOn, ...(once ? {} : { anchorDay: dayOfMonth(sendOn) }), updatedAt: new Date() })
      .where(
        and(
          eq(schema.recurringInvoices.id, rec.id),
          eq(schema.recurringInvoices.status, rec.status),
          eq(schema.recurringInvoices.nextRunDate, rec.nextRunDate),
        ),
      )
      .returning();
    if (!updated) throw Errors.conflict("This schedule just changed. Refresh and try again.");
    return { recurring: updated };
  }

  if (action === "issue_now") {
    // "Issue now" bills the upcoming cycle early: the schedule then moves one interval past it, so
    // the client is never billed twice for one period. If that cycle is already due, it is the one
    // the worker would have issued, and the schedule jumps to its next future date.
    const nextRunDate = once
      ? rec.nextRunDate
      : rec.nextRunDate <= today
        ? nextFutureDate(rec.nextRunDate, rec.interval, today, rec.anchorDay)
        : addInterval(rec.nextRunDate, rec.interval, rec.anchorDay);
    // Claim the cycle exactly like the worker does, so a concurrent run can't issue it too.
    const claimed = await claimCycle(rec, today, nextRunDate, eq(schema.recurringInvoices.status, rec.status));
    if (!claimed) throw Errors.conflict("This schedule just changed. Refresh and try again.");

    let inv: Invoice;
    try {
      inv = await spawnInvoiceForSchedule(claimed, today);
    } catch (e) {
      await releaseClaim(rec, nextRunDate);
      throw e;
    }
    const [updated] = await db
      .update(schema.recurringInvoices)
      .set({
        lastInvoiceId: inv.id,
        generatedCount: sql`${schema.recurringInvoices.generatedCount} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(schema.recurringInvoices.id, rec.id))
      .returning();
    notifyRecurringInvoiceIssued(inv, updated ?? claimed, { notifyMerchant: false });
    return { recurring: updated ?? claimed, invoice: inv };
  }

  const nextStatus: RecurringStatus = action === "pause" ? "paused" : action === "resume" ? "active" : "cancelled";
  // Resuming keeps the schedule on its own dates (and day of the month); a cycle that fell due
  // while paused is skipped, not billed late.
  const nextRunDate =
    action === "resume" && rec.nextRunDate <= today ? nextFutureDate(rec.nextRunDate, rec.interval, today, rec.anchorDay) : rec.nextRunDate;

  const [updated] = await db
    .update(schema.recurringInvoices)
    .set({
      status: nextStatus,
      cancelledBy: action === "cancel" ? "merchant" : null,
      nextRunDate,
      updatedAt: new Date(),
    })
    .where(eq(schema.recurringInvoices.id, rec.id))
    .returning();
  return { recurring: updated };
}

/**
 * Called when the client clicks "Unsubscribe / Stop future invoices" from their email or invoice page.
 * Leaves any already-issued invoice untouched and stops future cycles.
 */
export async function unsubscribeRecurringSchedule(
  id: string,
  token: string,
): Promise<{ recurring: RecurringInvoice; alreadyCancelled: boolean }> {
  if (!verifyUnsubscribeToken(id, token)) {
    throw Errors.forbidden("This unsubscribe link is invalid.");
  }
  const db = await getDb();
  const [rec] = await db.select().from(schema.recurringInvoices).where(eq(schema.recurringInvoices.id, id));
  if (!rec) throw Errors.notFound("Recurring schedule not found.");
  if (rec.status === "cancelled") {
    return { recurring: rec, alreadyCancelled: true };
  }
  const [updated] = await db
    .update(schema.recurringInvoices)
    .set({
      status: "cancelled",
      cancelledBy: "client",
      updatedAt: new Date(),
    })
    // Only the first of two simultaneous clicks cancels (and emails the merchant).
    .where(and(eq(schema.recurringInvoices.id, rec.id), ne(schema.recurringInvoices.status, "cancelled")))
    .returning();
  if (!updated) {
    const current = await getRecurringInvoice(id);
    return { recurring: current ?? rec, alreadyCancelled: true };
  }
  notifyRecurringUnsubscribed(updated);
  return { recurring: updated, alreadyCancelled: false };
}

export function publicRecurringInvoice(rec: RecurringInvoice) {
  return {
    id: rec.id,
    merchantAddress: rec.merchantAddress,
    merchantName: rec.merchantName,
    clientName: rec.clientName,
    clientEmail: rec.clientEmail,
    items: rec.items,
    currency: rec.currency,
    total: rec.total,
    note: rec.note,
    interval: rec.interval,
    dueDays: rec.dueDays,
    dueDate: rec.dueDate ?? null,
    nextRunDate: rec.nextRunDate,
    lastRunDate: rec.lastRunDate,
    lastInvoiceId: rec.lastInvoiceId,
    generatedCount: rec.generatedCount,
    status: rec.status,
    cancelledBy: rec.cancelledBy ?? null,
    createdAt: rec.createdAt.toISOString(),
  };
}

export type PublicRecurringInvoice = ReturnType<typeof publicRecurringInvoice>;

/**
 * Summary attached to GET /api/invoices/[id] when an invoice belongs to a recurring schedule. Null
 * for a scheduled one-off: once sent it is an ordinary invoice, with nothing to unsubscribe from.
 */
export function invoiceRecurringSummary(rec: RecurringInvoice) {
  if (rec.interval === "once") return null;
  return {
    id: rec.id,
    interval: rec.interval,
    status: rec.status,
    cancelledBy: rec.cancelledBy ?? null,
    unsubscribePath: recurringUnsubscribePath(rec.id),
  };
}

export type InvoiceRecurringSummary = NonNullable<ReturnType<typeof invoiceRecurringSummary>>;
