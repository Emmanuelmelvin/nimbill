import { formatFiat } from "../currencies";
import type { Invoice, RecurringInvoice } from "../db/schema";
import { amountDue, toCents } from "../gift-card-ledger";
import { nimbillNumber } from "../nimbill-number";
import { recurringUnsubscribePath, recurringUnsubscribeToken } from "../recurring";
import { appUrl, capitalize, endSentence, INTERVAL_NOUN, MERCHANT_WHY, oneLine } from "./format";
import { renderEmail, type Email } from "./render";
import { Actions, Details, EmailLayout, Footnote, InlineLink, Note, type DetailRow } from "./ui";

// Emails for invoices made from a schedule: recurring ones, and scheduled one-offs (interval
// "once"). A one-off has no future invoices, so no schedule rows and nothing to unsubscribe from.

/** To the client when a schedule issues an invoice: the payment link and Nimbill number. */
export function recurringClientEmail(inv: Invoice, rec: Pick<RecurringInvoice, "id" | "interval">): Promise<Email> {
  const merchant = oneLine(inv.merchantName);
  const client = oneLine(inv.clientName);
  const amount = formatFiat(inv.total, inv.currency);
  const cadence = INTERVAL_NOUN[rec.interval] ?? rec.interval;
  const once = rec.interval === "once";
  const nbNumber = nimbillNumber(inv.id);
  const assets = inv.merchantEvmAddress ? "NIM or USDT" : "NIM";
  // A prepaid balance with the merchant pays it first (lib/gift-cards.ts applyPrepaidIfAny).
  const prepaid = toCents(inv.creditApplied);
  const paidFromBalance = inv.status === "paid" && !inv.paidAsset;
  const due = formatFiat(amountDue(inv), inv.currency);

  const rows: DetailRow[] = [
    ["Invoice", inv.number],
    ["Nimbill number", nbNumber],
    ["From", merchant],
    ["Amount", amount],
  ];
  if (prepaid > 0) {
    rows.push(["From your prepaid balance", `−${formatFiat(inv.creditApplied!, inv.currency)}`]);
    rows.push(["Left to pay", paidFromBalance ? formatFiat(0, inv.currency) : due]);
  }
  if (!once) rows.push(["Schedule", capitalize(cadence)]);
  if (inv.dueDate) rows.push(["Due date", inv.dueDate]);

  const intro = endSentence(
    once
      ? `Hi ${client}, here is invoice ${inv.number} from ${merchant}`
      : `Hi ${client}, here is your ${cadence} invoice ${inv.number} from ${merchant}`,
  );

  // Gmail and Yahoo show their own "Unsubscribe" button from these headers. A click POSTs to the
  // API route, which stops the schedule (RFC 8058 one-click), the same as the link in the email.
  const headers = once
    ? undefined
    : {
        "List-Unsubscribe": `<${appUrl(`/api/recurring/${rec.id}/unsubscribe?token=${recurringUnsubscribeToken(rec.id)}`)}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      };

  return renderEmail(
    `Invoice ${inv.number} from ${merchant} (${amount})`,
    <EmailLayout heading={once ? `Invoice ${inv.number} from ${merchant}` : `Your ${cadence} invoice ${inv.number}`} intro={intro}>
      <Details rows={rows} />
      <Actions links={[{ href: appUrl(`/i/${inv.id}`), label: paidFromBalance ? "View invoice" : "View & pay invoice" }]} />
      <Note>
        {paidFromBalance
          ? `This invoice was paid in full from your prepaid balance with ${merchant}. There is nothing to pay.`
          : `You can pay ${prepaid > 0 ? due : amount} in ${assets} at the live rate using the link above, or by entering Nimbill number ${nbNumber} in Nimiq Pay.`}
      </Note>
      {once ? null : (
        <Footnote divider>
          Don&rsquo;t want future {cadence} invoices from {merchant}?{" "}
          {/* No full stop after the link: in the plain-text version it would end up glued to the URL. */}
          <InlineLink href={appUrl(recurringUnsubscribePath(rec.id))}>Unsubscribe from this recurring invoice</InlineLink>
        </Footnote>
      )}
    </EmailLayout>,
    headers ? { headers } : undefined,
  );
}

/** To the merchant when a schedule issues an invoice, so they can also share it on WhatsApp or by link. */
export function recurringMerchantEmail(inv: Invoice, rec: Pick<RecurringInvoice, "interval" | "nextRunDate">): Promise<Email> {
  const client = oneLine(inv.clientName);
  const amount = formatFiat(inv.total, inv.currency);
  const cadence = INTERVAL_NOUN[rec.interval] ?? rec.interval;
  const once = rec.interval === "once";

  const rows: DetailRow[] = [
    ["Invoice", inv.number],
    ["Client", client],
    ["Amount", amount],
  ];
  if (!once) rows.push(["Schedule", capitalize(cadence)], ["Next invoice", rec.nextRunDate]);
  if (inv.dueDate) rows.push(["Due date", inv.dueDate]);

  const deliveryNote = inv.clientEmail
    ? `A copy was also emailed to ${inv.clientEmail}. You can still share the payment link directly on WhatsApp or in person.`
    : endSentence(`Open the invoice to share the payment link or Nimbill number with ${client}`);

  return renderEmail(
    once ? `${inv.number} sent to ${client} (${amount})` : `${inv.number} created for ${client} (${amount})`,
    <EmailLayout
      heading={once ? `Invoice ${inv.number} went out` : `Invoice ${inv.number} is ready`}
      intro={
        once
          ? `Your scheduled invoice ${inv.number} for ${client} went out today.`
          : `Your ${cadence} invoice ${inv.number} for ${client} is ready.`
      }
    >
      <Details rows={rows} />
      <Actions links={[{ href: appUrl(`/i/${inv.id}`), label: "Open invoice" }]} />
      <Note>{deliveryNote}</Note>
      <Footnote>{MERCHANT_WHY}</Footnote>
    </EmailLayout>,
  );
}

/** To the merchant when a client unsubscribes from a recurring schedule. */
export function recurringUnsubscribedEmail(
  rec: Pick<RecurringInvoice, "clientName" | "clientEmail" | "total" | "currency" | "interval">,
): Promise<Email> {
  const client = oneLine(rec.clientName);
  const amount = formatFiat(rec.total, rec.currency);
  const cadence = INTERVAL_NOUN[rec.interval] ?? rec.interval;

  const rows: DetailRow[] = [
    ["Client", client],
    ...(rec.clientEmail ? [["Client email", rec.clientEmail] as const] : []),
    ["Amount", amount],
    ["Schedule", `${capitalize(cadence)} (stopped by client)`],
  ];

  return renderEmail(
    `${client} unsubscribed from your ${cadence} invoice (${amount})`,
    <EmailLayout heading="Recurring invoices stopped" intro={`${client} opted out of future ${cadence} invoices.`}>
      <Details rows={rows} />
      <Actions links={[{ href: appUrl("/invoices?view=recurring"), label: "View recurring schedules" }]} />
      <Note>Any invoices already sent stay open as they are, and no new recurring invoices will be generated for this schedule.</Note>
      <Footnote>{MERCHANT_WHY}</Footnote>
    </EmailLayout>,
  );
}
