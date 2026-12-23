import type { PublicCheque } from "./cheques";
import { formatAsset, formatFiat } from "./currencies";

/** How much a cheque is for, in the unit it was written in. */
export const amountText = (c: Pick<PublicCheque, "currency" | "fiatAmount" | "amount">) =>
  c.currency === "NIM" ? formatAsset(c.amount, "NIM") : formatFiat(c.fiatAmount, c.currency);

/** Who a cheque came from or went to, as one line for a list. */
export function chequeTitle(c: PublicCheque): string {
  if (c.direction === "received") return `From ${c.writer.name}${c.writer.handle ? ` · ${c.writer.handle}` : ""}`;
  if (c.recipient.kind === "tag") return `To ${c.recipient.handle}`;
  return c.status === "cashed" && c.claimedBy ? `Free cheque · cashed by ${c.claimedBy.name}` : "Free cheque · anyone";
}

/** Where a cheque stands, worded for the person looking at it. */
export function statusLabel(c: PublicCheque): string {
  const received = c.direction === "received";
  switch (c.status) {
    case "funded":
      return received ? "Ready to cash" : "Funded · open";
    case "settling":
      return "Cashing…";
    case "cashed":
      return received ? "Cashed by you ✓" : "Cashed ✓";
    case "cancelled":
      return "Cancelled";
    default:
      return "Unfunded";
  }
}
