import { formatAsset, formatFiat } from "../currencies";
import type { Invoice } from "../db/schema";
import { invoiceCreditName } from "../gift-card-names";
import { buildReceiptPdf } from "../receipt-pdf";
import { appUrl, formatUtc, MERCHANT_WHY, oneLine } from "./format";
import { renderEmail, type Email } from "./render";
import { Actions, Details, EmailLayout, Footnote, Note, SectionLabel, type DetailRow } from "./ui";

/** The gift cards or prepaid balance that paid part of `inv` (or all of it), or null. */
function creditOn(inv: Invoice) {
  const amount = inv.giftCardId ? Number(inv.creditApplied ?? 0) : 0;
  if (amount <= 0) return null;
  return { amount, ...invoiceCreditName({ giftCardId: inv.giftCardId!, giftCardCount: inv.giftCardCount }) };
}

/** The merchant's "invoice paid" message. */
export function paidEmail(inv: Invoice): Promise<Email> {
  const client = oneLine(inv.clientName);
  const amount = formatFiat(inv.total, inv.currency);
  const tip = Number(inv.paidTip ?? 0);

  const rows: DetailRow[] = [
    ["Invoice", inv.number],
    ["Client", client],
    ["Amount", amount],
  ];
  const credit = creditOn(inv);
  if (tip > 0) rows.push(["Tip", formatFiat(tip, inv.currency)]);
  if (credit) rows.push([`From ${credit.a}`, formatFiat(credit.amount, inv.currency)]);
  if (inv.paidAsset && inv.paidAmount) rows.push(["Received", formatAsset(inv.paidAmount, inv.paidAsset)]);
  if (inv.paidAt) rows.push(["Paid", formatUtc(inv.paidAt)]);

  const intro =
    (tip > 0
      ? `${client} paid invoice ${inv.number} and added a ${formatFiat(tip, inv.currency)} tip.`
      : `${client} paid invoice ${inv.number}.`) +
    (credit ? ` ${formatFiat(credit.amount, inv.currency)} of it came off ${credit.a} you issued.` : "");

  return renderEmail(
    `${inv.number} paid: ${amount} from ${client}`,
    <EmailLayout heading={`Invoice ${inv.number} was paid`} intro={intro}>
      <Details rows={rows} />
      <Actions links={[{ href: appUrl(`/i/${inv.id}`), label: "View invoice" }]} />
      <Note>
        {inv.paidAsset
          ? "The payment went straight to your wallet and was verified on-chain."
          : credit?.plural
            ? `The ${credit.name} covered all of it, so no coins moved this time. You were paid when the cards were bought.`
            : `The ${credit?.name ?? "gift card"} covered all of it, so no coins moved this time. You were paid when the card was bought.`}
      </Note>
      <Footnote>{MERCHANT_WHY}</Footnote>
    </EmailLayout>,
  );
}

/**
 * The payer's confirmation: full payment details, links to the receipt online and as a PDF, and
 * the PDF itself attached.
 */
export function payerReceiptEmail(inv: Invoice): Promise<Email> {
  const merchant = oneLine(inv.merchantName);
  const client = oneLine(inv.clientName);
  const amount = formatFiat(inv.total, inv.currency);
  const tip = Number(inv.paidTip ?? 0);
  const totalPaid = formatFiat(Number(inv.total) + tip, inv.currency);
  const rate = Number(inv.paidRate ?? 0);

  const rows: DetailRow[] = [
    ["Invoice", inv.number],
    ["Paid to", merchant],
    ["Billed to", client],
    ["Amount", amount],
  ];
  const credit = creditOn(inv);
  if (tip > 0) rows.push(["Tip", formatFiat(tip, inv.currency)]);
  if (credit) rows.push([`Paid with ${credit.name}`, formatFiat(credit.amount, inv.currency)]);
  if (tip > 0 || credit) rows.push(["Total paid", totalPaid]);
  if (inv.paidAsset && inv.paidAmount) rows.push(["Paid with", formatAsset(inv.paidAmount, inv.paidAsset)]);
  if (inv.paidAsset && rate > 0) {
    const shown = rate < 0.01 ? rate.toPrecision(4) : rate.toLocaleString("en", { maximumFractionDigits: 4 });
    rows.push(["Rate used", `1 ${inv.paidAsset} = ${shown} ${inv.currency}`]);
  }
  if (inv.paidAsset) rows.push(["Network", inv.paidAsset === "USDT" ? "Polygon (USDT)" : "Nimiq"]);
  if (inv.paidAt) rows.push(["Paid", formatUtc(inv.paidAt)]);
  if (inv.paidTxHash) rows.push(["Transaction", inv.paidTxHash]);

  const items: DetailRow[] = inv.items.map((it) => [
    <>
      <span style={{ color: "#000000" }}>{it.description}</span>
      {it.quantity !== 1 ? <span> × {it.quantity}</span> : null}
    </>,
    formatFiat(it.quantity * it.unitPrice, inv.currency),
  ]);

  const how = inv.paidAsset ? "is confirmed on-chain" : `was paid with your ${credit?.name ?? "gift card"}`;
  const intro =
    tip > 0
      ? `Hi ${client}, your payment of ${totalPaid} (including a ${formatFiat(tip, inv.currency)} tip) for invoice ${inv.number} to ${merchant} ${how}.`
      : `Hi ${client}, your payment of ${amount} for invoice ${inv.number} to ${merchant} ${how}.`;

  return renderEmail(
    `Receipt for ${inv.number}: ${totalPaid} paid to ${merchant}`,
    <EmailLayout label="NimBill · Payment Receipt" heading={`Payment confirmed: ${totalPaid}`} intro={intro}>
      <Details rows={rows} />
      {items.length ? (
        <>
          <SectionLabel>Items</SectionLabel>
          <Details rows={items} />
        </>
      ) : null}
      <Actions
        links={[
          { href: appUrl(`/api/invoices/${inv.id}/receipt`), label: "Download receipt (PDF)" },
          { href: appUrl(`/i/${inv.id}/receipt`), label: "View receipt" },
        ]}
      />
      <Note>
        Your PDF receipt is attached to this email, and you can also download it as a PDF or view the {inv.paidAsset ? "on-chain " : ""}
        receipt anytime using the links above.
      </Note>
      <Footnote>You received this email because this address was provided for the invoice receipt on NimBill.</Footnote>
    </EmailLayout>,
    {
      attachments: [
        {
          filename: `NimBill-Receipt-${inv.number}.pdf`,
          content: buildReceiptPdf(inv).toString("base64"),
          contentType: "application/pdf",
        },
      ],
    },
  );
}
