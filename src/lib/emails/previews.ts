import "server-only";
import type { Invoice, RecurringInvoice, WebhookEndpoint } from "../db/schema";
import {
  paidEmail,
  payerReceiptEmail,
  recurringClientEmail,
  recurringMerchantEmail,
  recurringUnsubscribedEmail,
  removedEmail,
  warningEmail,
  type Email,
} from "./index";

// Made-up data for the email previews at /dev/emails (development only). Long names on purpose,
// so a preview shows how the layout copes with them.

const now = new Date();
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);

const invoice: Invoice = {
  id: "abc2345678",
  number: "INV-0042",
  merchantAddress: "NQ07 0000 0000 0000 0000 0000 0000 0000 0000",
  merchantName: "Studio Kibo Design and Illustration Co.",
  merchantEvmAddress: "0x1111111111111111111111111111111111111111",
  clientName: "Acme Corporation International",
  clientEmail: "billing@acme.example",
  payerEmail: "payer@acme.example",
  items: [
    { description: "Monthly design retainer", quantity: 1, unitPrice: 450 },
    { description: "Extra revision rounds", quantity: 2, unitPrice: 25 },
  ],
  currency: "USD",
  total: "500.00",
  note: "Thank you!",
  dueDate: "2026-12-06",
  status: "unpaid",
  isDemo: false,
  source: "direct",
  productId: null,
  createdAt: hoursAgo(26),
  paidAsset: null,
  paidAmount: null,
  paidRate: null,
  paidTxHash: null,
  paidFrom: null,
  paidAt: null,
  paidUsd: null,
  paidTip: null,
  viewedAt: null,
  integrationId: null,
  reference: null,
  metadata: null,
  returnUrl: null,
  recurringId: "rec_23456789ab",
  expiresAt: null,
  receiptEmailsSent: 0,
  giftCardId: null,
  creditApplied: null,
  giftCardCount: null,
};

const paid: Invoice = {
  ...invoice,
  status: "paid",
  paidAsset: "NIM",
  paidAmount: "156810000",
  paidRate: "0.3348",
  paidTxHash: "8f3c".repeat(16),
  paidFrom: "NQ16 ADMA EM3A 32VA BTBJ SA58 B0FV 909J FQE4",
  paidAt: hoursAgo(1),
  paidUsd: "525.000000",
  paidTip: "25.00",
};

const schedule: Pick<RecurringInvoice, "id" | "interval" | "nextRunDate"> = {
  id: "rec_23456789ab",
  interval: "monthly",
  nextRunDate: "2026-12-29",
};

const endpoint: WebhookEndpoint = {
  id: "we_preview",
  merchantAddress: invoice.merchantAddress,
  url: "https://shop.example.com/api/nimbill/webhook",
  returnOrigin: null,
  secretEnc: "",
  previousSecretEnc: null,
  previousExpiresAt: null,
  enabled: true,
  events: ["invoice.paid"],
  failingSince: hoursAgo(25),
  consecutiveFailures: 14,
  warnedAt: now,
  disabledReason: null,
  disabledAt: null,
  createdAt: hoursAgo(24 * 30),
  updatedAt: hoursAgo(25),
};

/** Every email, by the name used in its preview URL. */
export const EMAIL_PREVIEWS: Record<string, { who: string; build: () => Promise<Email> }> = {
  "invoice-paid": { who: "Merchant, when an invoice is paid", build: () => paidEmail(paid) },
  "payer-receipt": { who: "Payer, when their payment is confirmed (PDF attached)", build: () => payerReceiptEmail(paid) },
  "recurring-client": { who: "Client, when a recurring invoice is issued", build: () => recurringClientEmail(invoice, schedule) },
  "scheduled-client": {
    who: "Client, when a scheduled one-off invoice goes out",
    build: () => recurringClientEmail(invoice, { ...schedule, interval: "once" }),
  },
  "recurring-merchant": { who: "Merchant, when a recurring invoice is issued", build: () => recurringMerchantEmail(invoice, schedule) },
  "scheduled-merchant": {
    who: "Merchant, when a scheduled one-off invoice goes out",
    build: () => recurringMerchantEmail(invoice, { ...schedule, interval: "once" }),
  },
  "recurring-unsubscribed": {
    who: "Merchant, when a client stops a recurring invoice",
    build: () => recurringUnsubscribedEmail({ ...invoice, interval: "monthly" }),
  },
  "webhook-warning": { who: "Merchant, when their webhook URL keeps failing", build: () => warningEmail(endpoint, now) },
  "webhook-removed": {
    who: "Merchant, when NimBill turns their webhooks off",
    build: () => removedEmail({ ...endpoint, enabled: false, disabledReason: "failing", disabledAt: now, failingSince: hoursAgo(24 * 5) }),
  },
};
