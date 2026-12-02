import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { getDb, schema } from "./db";
import type { GiftCard, GiftCardKind, Invoice } from "./db/schema";

// The balance moves behind gift cards and prepaid balances (lib/gift-cards.ts has the rest). Kept
// apart, with no import of lib/invoices.ts, so markPaid can call it without an import cycle.
//
// A card's balance only ever moves inside one SQL statement that also moves the matching
// gift_card_uses row and the invoice, so the three can never disagree: neon-http has no
// interactive transactions, and a single statement is all-or-nothing on every driver.

/** Whole cents of a decimal string ("1500.5" → 150050). Amounts here always have 2 decimals. */
export const toCents = (s: string | number | null | undefined) => Math.round(Number(s ?? 0) * 100);
export const fromCents = (n: number) => (n / 100).toFixed(2);

/** "gc_…" for gift cards, "pb_…" for prepaid balances: an invoice knows which kind paid it from the id alone. */
export const giftCardIdPrefix = (kind: GiftCardKind) => (kind === "prepaid" ? "pb" : "gc");
export const kindOfGiftCardId = (id: string): GiftCardKind => (id.startsWith("pb_") ? "prepaid" : "gift_card");

/** What is still to pay on an invoice after its gift card. */
export const amountDue = (inv: Pick<Invoice, "total" | "creditApplied">) =>
  fromCents(Math.max(0, toCents(inv.total) - toCents(inv.creditApplied)));

type Rows<T> = { rows: T[] };

/**
 * The invoice that funds a card was just paid: the card can be spent from now on. Only matches a
 * pending card, so it runs once however often it's called. Returns the card it switched on.
 */
export async function activateFundedCard(inv: Invoice): Promise<GiftCard | null> {
  const db = await getDb();
  const [card] = await db
    .update(schema.giftCards)
    .set({ status: "active", balance: sql`${schema.giftCards.amount}`, activatedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(schema.giftCards.fundingInvoiceId, inv.id), eq(schema.giftCards.status, "pending")))
    .returning();
  return card ?? null;
}

/**
 * An invoice with a gift card on it was just paid with a price locked while `lockedCredit` was taken
 * off. Usually that is everything on the card for it. If the card went on after the price was locked,
 * the payment already covered more, so the difference goes back on the card. Returns the invoice as
 * it is now. Idempotent: it only moves a "held" use.
 */
export async function settleCreditOnPaid(inv: Invoice, lockedCredit: string): Promise<Invoice> {
  if (!inv.giftCardId) return inv;
  const held = toCents(inv.creditApplied);
  const spent = Math.min(held, toCents(lockedCredit));
  const surplus = held - spent;
  const db = await getDb();
  if (surplus === 0) {
    await db
      .update(schema.giftCardUses)
      .set({ status: "spent", settledAt: new Date() })
      .where(and(eq(schema.giftCardUses.invoiceId, inv.id), eq(schema.giftCardUses.status, "held")));
    return inv;
  }
  const res = (await db.execute(sql`
    WITH u AS (
      UPDATE gift_card_uses
      SET status = ${spent > 0 ? "spent" : "released"}, amount = ${spent > 0 ? fromCents(spent) : sql`amount`}, settled_at = now()
      WHERE invoice_id = ${inv.id} AND status = 'held'
      RETURNING gift_card_id
    ), c AS (
      UPDATE gift_cards g
      SET balance = (g.balance::numeric + ${fromCents(surplus)}::numeric)::text, updated_at = now()
      FROM u WHERE g.id = u.gift_card_id
      RETURNING g.id
    )
    UPDATE invoices
    SET credit_applied = ${spent > 0 ? fromCents(spent) : null}, gift_card_id = ${spent > 0 ? inv.giftCardId : null}
    WHERE id = ${inv.id} AND EXISTS (SELECT 1 FROM u)
    RETURNING id
  `)) as unknown as Rows<{ id: string }>;
  if (!res.rows.length) return inv;
  const [fresh] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, inv.id));
  return fresh ?? inv;
}

/**
 * Put what a card took off an invoice back on the card, and take it off the invoice. `when`:
 * "unpaid" while the invoice can still be paid (the payer or the merchant removed the card),
 * "closed" once it was cancelled or expired. Never for a paid invoice: the status check sits in
 * the same statement, so a payment landing at the same moment wins and nothing goes back.
 * Returns whether anything went back.
 */
export async function releaseCredit(invoiceId: string, when: "unpaid" | "closed"): Promise<boolean> {
  const db = await getDb();
  const statuses = when === "unpaid" ? sql`('unpaid')` : sql`('cancelled', 'expired')`;
  const res = (await db.execute(sql`
    WITH i AS (
      UPDATE invoices SET gift_card_id = NULL, credit_applied = NULL
      WHERE id = ${invoiceId} AND status IN ${statuses} AND gift_card_id IS NOT NULL
      RETURNING id
    ), u AS (
      UPDATE gift_card_uses SET status = 'released', settled_at = now()
      WHERE invoice_id = ${invoiceId} AND status = 'held' AND EXISTS (SELECT 1 FROM i)
      RETURNING gift_card_id, amount
    )
    UPDATE gift_cards g
    SET balance = (g.balance::numeric + u.amount::numeric)::text, updated_at = now()
    FROM u WHERE g.id = u.gift_card_id
    RETURNING g.id
  `)) as unknown as Rows<{ id: string }>;
  return res.rows.length > 0;
}
