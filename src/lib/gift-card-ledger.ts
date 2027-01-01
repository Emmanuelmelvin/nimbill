import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import { getDb, schema } from "./db";
import type { GiftCard, GiftCardKind, GiftCardUse, Invoice } from "./db/schema";

// The balance moves behind gift cards and prepaid balances (lib/gift-cards.ts has the rest). Kept
// apart, with no import of lib/invoices.ts, so markPaid can call it without an import cycle.
//
// A card's balance only ever moves inside one SQL statement that also moves the matching
// gift_card_uses row and the invoice, so the three can never disagree: a single statement is
// all-or-nothing on every driver, and not all of them have interactive transactions.

/** Whole cents of a decimal string ("1500.5" → 150050). Amounts here always have 2 decimals. */
export const toCents = (s: string | number | null | undefined) => Math.round(Number(s ?? 0) * 100);
export const fromCents = (n: number) => (n / 100).toFixed(2);

/** "gc_…" for gift cards, "pb_…" for prepaid balances: an invoice knows which kind paid it from the id alone. */
export const giftCardIdPrefix = (kind: GiftCardKind) => (kind === "prepaid" ? "pb" : "gc");
export const kindOfGiftCardId = (id: string): GiftCardKind => (id.startsWith("pb_") ? "prepaid" : "gift_card");

/** What is still to pay on an invoice after its gift cards. */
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

/** The cards' parts still held on an unpaid invoice, in the order they went on. */
export async function heldUses(invoiceId: string): Promise<GiftCardUse[]> {
  const db = await getDb();
  return db
    .select()
    .from(schema.giftCardUses)
    .where(and(eq(schema.giftCardUses.invoiceId, invoiceId), eq(schema.giftCardUses.status, "held")))
    .orderBy(asc(schema.giftCardUses.createdAt), asc(schema.giftCardUses.id));
}

/**
 * An invoice with gift cards on it was just paid with a price locked while `lockedCredit` was taken
 * off. Usually that is everything the cards held for it. If a card went on after the price was locked,
 * the payment already covered more, so the difference goes back on the cards, the last one put on
 * first. Returns the invoice as it is now. Idempotent: it only moves "held" uses.
 */
export async function settleCreditOnPaid(inv: Invoice, lockedCredit: string): Promise<Invoice> {
  if (!inv.giftCardId) return inv;
  const held = await heldUses(inv.id);
  if (!held.length) return inv;
  let keepLeft = Math.min(
    held.reduce((n, u) => n + toCents(u.amount), 0),
    toCents(lockedCredit),
  );
  const plan = held.map((u) => {
    const amount = toCents(u.amount);
    const keep = Math.min(amount, keepLeft);
    keepLeft -= keep;
    return { id: u.id, cardId: u.giftCardId, keep, back: amount - keep };
  });
  const db = await getDb();
  if (plan.every((p) => p.back === 0)) {
    await db
      .update(schema.giftCardUses)
      .set({ status: "spent", settledAt: new Date() })
      .where(and(eq(schema.giftCardUses.invoiceId, inv.id), eq(schema.giftCardUses.status, "held")));
    return inv;
  }
  const kept = plan.filter((p) => p.keep > 0);
  const spent = kept.reduce((n, p) => n + p.keep, 0);
  const values = sql.join(
    plan.map((p) => sql`(${p.id}::text, ${fromCents(p.keep)}::text, ${fromCents(p.back)}::text)`),
    sql`, `,
  );
  const res = (await db.execute(sql`
    WITH plan(id, keep, back) AS (VALUES ${values}),
    u AS (
      UPDATE gift_card_uses g
      SET status = CASE WHEN p.keep::numeric > 0 THEN 'spent' ELSE 'released' END,
          amount = CASE WHEN p.keep::numeric > 0 THEN p.keep ELSE g.amount END,
          settled_at = now()
      FROM plan p
      WHERE g.id = p.id AND g.invoice_id = ${inv.id} AND g.status = 'held'
      RETURNING g.gift_card_id, p.back
    ), c AS (
      UPDATE gift_cards g
      SET balance = (g.balance::numeric + u.back::numeric)::text, updated_at = now()
      FROM u WHERE g.id = u.gift_card_id AND u.back::numeric > 0
      RETURNING g.id
    )
    UPDATE invoices
    SET credit_applied = ${spent > 0 ? fromCents(spent) : null}, gift_card_id = ${kept[0]?.cardId ?? null},
        gift_card_count = ${kept.length || null}
    WHERE id = ${inv.id} AND EXISTS (SELECT 1 FROM u)
    RETURNING id
  `)) as unknown as Rows<{ id: string }>;
  if (!res.rows.length) return inv;
  const [fresh] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, inv.id));
  return fresh ?? inv;
}

/**
 * Take one card (its use `useId`) off an unpaid invoice: its part goes back on the card, and the
 * invoice keeps the other cards. Returns false when that card isn't on the invoice (anymore). Throws
 * when something else changed the invoice at the same moment, so nothing moved: try again.
 */
export async function releaseUse(invoiceId: string, useId: string): Promise<boolean> {
  const held = await heldUses(invoiceId);
  const use = held.find((u) => u.id === useId);
  if (!use) return false;
  const rest = held.filter((u) => u.id !== useId);
  const cents = (list: GiftCardUse[]) => list.reduce((n, u) => n + toCents(u.amount), 0);
  const db = await getDb();
  // All three change, or none: the division fails (and undoes the whole statement) when the
  // invoice isn't unpaid anymore, or another card went on or came off since the uses were read.
  await db.execute(sql`
    WITH i AS (
      UPDATE invoices
      SET credit_applied = ${rest.length ? fromCents(cents(rest)) : null}, gift_card_id = ${rest[0]?.giftCardId ?? null},
          gift_card_count = ${rest.length || null}
      WHERE id = ${invoiceId} AND status = 'unpaid' AND coalesce(credit_applied, '0')::numeric = ${fromCents(cents(held))}::numeric
      RETURNING id
    ), u AS (
      UPDATE gift_card_uses SET status = 'released', settled_at = now()
      WHERE id = ${useId} AND invoice_id = ${invoiceId} AND status = 'held' AND EXISTS (SELECT 1 FROM i)
      RETURNING gift_card_id, amount
    ), c AS (
      UPDATE gift_cards g
      SET balance = (g.balance::numeric + u.amount::numeric)::text, updated_at = now()
      FROM u WHERE g.id = u.gift_card_id
      RETURNING g.id
    )
    SELECT 1 / ((SELECT count(*) FROM i) * (SELECT count(*) FROM u) * (SELECT count(*) FROM c))::int AS ok
  `);
  return true;
}

/**
 * Put what every card took off an invoice back on its card, and take them all off the invoice. `when`:
 * "unpaid" while the invoice can still be paid (the payer or the merchant removed the cards),
 * "closed" once it was cancelled or expired. Never for a paid invoice: the status check sits in
 * the same statement, so a payment landing at the same moment wins and nothing goes back.
 * Returns whether anything went back.
 */
export async function releaseCredit(invoiceId: string, when: "unpaid" | "closed"): Promise<boolean> {
  const db = await getDb();
  const statuses = when === "unpaid" ? sql`('unpaid')` : sql`('cancelled', 'expired')`;
  const res = (await db.execute(sql`
    WITH i AS (
      UPDATE invoices SET gift_card_id = NULL, credit_applied = NULL, gift_card_count = NULL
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
