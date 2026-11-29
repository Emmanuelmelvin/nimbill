import "server-only";
import { eq } from "drizzle-orm";
import { after } from "next/server";
import { mail } from "./clients";
import { getDb, schema } from "./db";
import type { Invoice, RecurringInvoice } from "./db/schema";
import { paidEmail, payerReceiptEmail, recurringClientEmail, recurringMerchantEmail, recurringUnsubscribedEmail } from "./emails";
import { AppError } from "./errors";
import { logger } from "./logger";
import { metrics } from "./observability";

// When NimBill emails merchants and invoice payers. What the emails say lives in lib/emails.
// Addresses stay private: never exposed on PublicInvoice and never written to logs.

/** Run after the response is sent. A serverless function stays alive until it finishes. */
function inBackground(task: () => Promise<void>): void {
  try {
    after(task);
  } catch {
    void task(); // not inside a request (worker, scripts, tests): send in the background
  }
}

function logFailure(message: string, e: unknown, ids: Record<string, string>): void {
  const err = e as Error;
  logger.warn(message, { ...ids, error: err.message, ...(AppError.is(err) ? { code: err.code, details: err.details } : {}) });
}

/** The email the merchant saved in Settings, read at send time so changing it applies to every later email. */
async function merchantEmail(address: string): Promise<string | null> {
  const db = await getDb();
  const [merchant] = await db.select({ email: schema.merchants.email }).from(schema.merchants).where(eq(schema.merchants.address, address));
  return merchant?.email || null;
}

/**
 * Tell the merchant their invoice was paid (if they saved an email in Settings) and email the
 * payer their invoice payment confirmation + downloadable PDF receipt (if the payer or invoice has
 * an email).
 *
 * Call this once per invoice right after the unpaid -> paid update succeeds (markPaid in
 * lib/invoices.ts). It returns immediately: emails go out after the response is sent, and any
 * failure is only logged.
 */
export function notifyInvoicePaid(inv: Invoice): void {
  // Sample invoices from "Try it" are not real business (the dashboard hides them too).
  if (!mail.configured || inv.isDemo) return;
  inBackground(async () => {
    try {
      const to = await merchantEmail(inv.merchantAddress);
      if (to) {
        await mail.send({ to, ...(await paidEmail(inv)), idempotencyKey: `invoice-paid/${inv.id}` });
        logger.info("paid email sent", { invoiceId: inv.id });
        metrics.emailSent("paid", "sent");
      }
    } catch (e) {
      metrics.emailSent("paid", "failed");
      logFailure("paid email failed", e, { invoiceId: inv.id });
    }
    try {
      if (await sendPayerReceiptEmail(inv)) {
        logger.info("payer receipt email sent", { invoiceId: inv.id });
        metrics.emailSent("payer_receipt", "sent");
      }
    } catch (e) {
      metrics.emailSent("payer_receipt", "failed");
      logFailure("payer receipt email failed", e, { invoiceId: inv.id });
    }
  });
}

/**
 * Send the paid invoice + PDF receipt email to the payer (`overrideEmail`, `inv.payerEmail`, or
 * `inv.clientEmail`). Returns true when an email was sent.
 */
export async function sendPayerReceiptEmail(inv: Invoice, overrideEmail?: string): Promise<boolean> {
  const to = (overrideEmail ?? inv.payerEmail ?? inv.clientEmail ?? "").trim();
  if (!to || !mail.configured) return false;
  await mail.send({
    to,
    ...(await payerReceiptEmail(inv)),
    idempotencyKey: `invoice-payer-receipt/${inv.id}/${to.toLowerCase()}`,
  });
  return true;
}

/**
 * Send recurring invoice notifications when a cycle's invoice is issued:
 * 1. To the client (`inv.clientEmail`, if provided) with the payment link and Nimbill number.
 * 2. To the merchant (`merchants.email`, if saved in Settings and `notifyMerchant` is true) so they
 *    can also share the invoice via WhatsApp or link.
 */
export function notifyRecurringInvoiceIssued(
  inv: Invoice,
  rec: Pick<RecurringInvoice, "id" | "interval" | "nextRunDate">,
  options?: { notifyMerchant?: boolean },
): void {
  if (!mail.configured || inv.isDemo) return;
  const notifyMerchant = options?.notifyMerchant ?? true;
  const ids = { invoiceId: inv.id, recurringId: rec.id };
  inBackground(async () => {
    if (inv.clientEmail) {
      try {
        await mail.send({ to: inv.clientEmail, ...(await recurringClientEmail(inv, rec)), idempotencyKey: `recurring-client/${inv.id}` });
        logger.info("recurring client email sent", ids);
        metrics.emailSent("recurring_client", "sent");
      } catch (e) {
        metrics.emailSent("recurring_client", "failed");
        logFailure("recurring client email failed", e, ids);
      }
    }
    if (notifyMerchant) {
      try {
        const to = await merchantEmail(inv.merchantAddress);
        if (to) {
          await mail.send({ to, ...(await recurringMerchantEmail(inv, rec)), idempotencyKey: `recurring-merchant/${inv.id}` });
          logger.info("recurring merchant email sent", ids);
          metrics.emailSent("recurring_merchant", "sent");
        }
      } catch (e) {
        metrics.emailSent("recurring_merchant", "failed");
        logFailure("recurring merchant email failed", e, ids);
      }
    }
  });
}

/** Tell the merchant when a client unsubscribes from a recurring invoice schedule. */
export function notifyRecurringUnsubscribed(rec: RecurringInvoice): void {
  if (!mail.configured) return;
  inBackground(async () => {
    try {
      const to = await merchantEmail(rec.merchantAddress);
      if (!to) return;
      await mail.send({ to, ...(await recurringUnsubscribedEmail(rec)), idempotencyKey: `recurring-unsubscribed/${rec.id}` });
      logger.info("recurring unsubscribed email sent", { recurringId: rec.id });
      metrics.emailSent("recurring_unsubscribed", "sent");
    } catch (e) {
      metrics.emailSent("recurring_unsubscribed", "failed");
      logFailure("recurring unsubscribed email failed", e, { recurringId: rec.id });
    }
  });
}
