// Every email NimBill sends, built with React Email. Each builder returns subject, HTML and plain
// text (plus attachments or headers where needed), ready for `mail.send({ to, ...email })`.
// Preview them all in the browser at /dev/emails while `next dev` runs.
export { paidEmail, payerReceiptEmail } from "./invoice-paid";
export { recurringClientEmail, recurringMerchantEmail, recurringUnsubscribedEmail } from "./recurring";
export type { Email } from "./render";
export { removedEmail, warningEmail } from "./webhooks";
