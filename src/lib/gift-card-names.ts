import type { GiftCardKind } from "./db/schema";

// What to call the cards that paid (part of) an invoice, in receipts, emails and on the invoice:
// "a gift card", "gift cards", "a prepaid balance", or "a prepaid balance and gift cards" when a
// client's prepaid balance went on first and the payer added cards after. Safe in the browser.

export type CreditName = {
  /** "gift card", "gift cards", "prepaid balance", "prepaid balance and gift card" */
  name: string;
  /** With "a" where it needs one: "a gift card", "gift cards", "a prepaid balance and gift cards" */
  a: string;
  /** More than one card: "the cards were", not "the card was". */
  plural: boolean;
};

/** `kind`: the first card on the invoice. `count`: how many there are (null = 1). */
export function creditName(kind: GiftCardKind, count?: number | null): CreditName {
  const n = Math.max(1, count ?? 1);
  if (kind === "prepaid") {
    if (n === 1) return { name: "prepaid balance", a: "a prepaid balance", plural: false };
    const name = `prepaid balance and gift card${n > 2 ? "s" : ""}`;
    return { name, a: `a ${name}`, plural: true };
  }
  return n === 1 ? { name: "gift card", a: "a gift card", plural: false } : { name: "gift cards", a: "gift cards", plural: true };
}

/** "Gift cards" */
export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** What paid part of an invoice: from its first card's id ("pb_…" = prepaid balance) and its count. */
export const invoiceCreditName = (inv: { giftCardId: string; giftCardCount: number | null }) =>
  creditName(inv.giftCardId.startsWith("pb_") ? "prepaid" : "gift_card", inv.giftCardCount);
