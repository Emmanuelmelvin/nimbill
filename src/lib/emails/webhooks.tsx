import type { WebhookEndpoint } from "../db/schema";
import { removalDate } from "../webhook-policy";
import { appUrl, formatUtc } from "./format";
import { renderEmail, type Email } from "./render";
import { Actions, Details, EmailLayout, Footnote, Paragraph, type DetailRow } from "./ui";

// Emails about a store's webhook URL that keeps failing (see lib/webhook-health.ts).

function WebhookEmail({ heading, paragraphs, rows, button }: { heading: string; paragraphs: string[]; rows: DetailRow[]; button: string }) {
  return (
    <EmailLayout label="NimBill · Webhooks" heading={heading}>
      {paragraphs.map((p) => (
        <Paragraph key={p}>{p}</Paragraph>
      ))}
      <Details rows={rows} spaced />
      <Actions links={[{ href: appUrl("/settings#webhooks"), label: button }]} />
      <Footnote>You get this email because webhooks are set up for your NimBill board and your email is saved in Settings.</Footnote>
    </EmailLayout>
  );
}

/** "Your webhook URL is failing, it will be removed." */
export function warningEmail(ep: WebhookEndpoint, now = new Date()): Promise<Email> {
  const since = ep.failingSince ?? now;
  const removeAt = removalDate(since, ep.warnedAt ?? now, now);
  return renderEmail(
    `Action needed: your NimBill webhook URL will be removed on ${formatUtc(removeAt)}`,
    <WebhookEmail
      heading="Your webhook URL isn't answering"
      paragraphs={[
        `Every webhook NimBill sent to your store since ${formatUtc(since)} has failed (${ep.consecutiveFailures} attempts in a row).`,
        `If it keeps failing, webhooks will be removed on ${formatUtc(removeAt)}. Your store would then stop hearing about payments, and its signed requests to create invoices would be refused.`,
        "To keep them: make sure your server answers with a 2xx within 10 seconds, or change the URL in Settings → Webhooks. The first webhook that gets through clears this warning. You can check with Send test event, and open any event to see what your server answered.",
      ]}
      rows={[
        ["Webhook URL", ep.url],
        ["Failing since", formatUtc(since)],
        ["Removal on", formatUtc(removeAt)],
      ]}
      button="Open webhook settings"
    />,
  );
}

/** "Your webhook URL was removed." */
export function removedEmail(ep: WebhookEndpoint): Promise<Email> {
  const at = ep.disabledAt ?? new Date();
  return renderEmail(
    "Your NimBill webhooks were removed after repeated failures",
    <WebhookEmail
      heading="Webhooks were removed"
      paragraphs={[
        `Your webhook URL kept failing${ep.failingSince ? ` since ${formatUtc(ep.failingSince)}` : ""} (${ep.consecutiveFailures} attempts in a row), so NimBill removed it on ${formatUtc(at)}.`,
        "Your store no longer gets webhooks, and its signed requests to create invoices are refused. Payments to your board still reach your wallet as usual.",
        "To turn webhooks back on, fix your server and press Save in Settings → Webhooks. Your secret hasn't changed.",
      ]}
      rows={[
        ["Webhook URL", ep.url],
        ["Removed", formatUtc(at)],
      ]}
      button="Turn webhooks back on"
    />,
  );
}
