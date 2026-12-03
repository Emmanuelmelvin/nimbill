import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { and, asc, desc, eq, gt, inArray, ne, or, sql } from "drizzle-orm";
import { track } from "./analytics";
import { getDb, schema } from "./db";
import type { GiftCard, GiftCardKind, Invoice } from "./db/schema";
import { env, isProd } from "./env";
import { Errors } from "./errors";
import { DEFAULT_GIFT_CARD_DESIGN } from "./gift-card-designs";
import { amountDue, fromCents, giftCardIdPrefix, releaseCredit, releaseUse, toCents } from "./gift-card-ledger";
import { afterPaid, createInvoice, ensureMerchant, getInvoice, invoiceKind, isPastExpiry, newId } from "./invoices";
import { logger } from "./logger";
import { recordGiftCardUsed } from "./webhooks";

// Gift cards and prepaid balances: money paid to a merchant in advance and spent with them later.
//
// - A gift card is bought on the merchant's board (a product marked as a gift card) or issued by the
//   merchant. Whoever has its code can spend it on that merchant's invoices, in parts.
// - A prepaid balance (a retainer) is a client paying the merchant up front. The merchant's next
//   invoices to that client are paid from it automatically, until it runs out.
//
// NimBill never holds this money: it reached the merchant's wallet when the card was bought, like any
// invoice. A card is only the record of what is left to spend. Using one takes its amount off an
// invoice (lib/gift-card-ledger.ts moves the balance), and only the rest is paid on-chain. Several
// cards can go on one invoice, one after the other, each taking what it can off what is still left.
// Cards that cover a whole invoice pay it with no transaction at all.

// ---------- codes ----------

/** No 0/O, 1/I/L: codes are read out and typed by hand. 16 of these is about 79 bits. */
const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const CODE_LENGTH = 16;

function newCode(): string {
  const limit = 256 - (256 % CODE_ALPHABET.length);
  let out = "";
  while (out.length < CODE_LENGTH) {
    for (const b of randomBytes(CODE_LENGTH)) if (b < limit && out.length < CODE_LENGTH) out += CODE_ALPHABET[b % CODE_ALPHABET.length];
  }
  return out;
}

/** The 16 code characters from whatever was typed or pasted ("gift-abcd efgh…"), or null. */
export function normalizeCode(raw: string): string | null {
  let s = raw.toUpperCase().replace(/[^0-9A-Z]/g, "");
  // "I" isn't in the alphabet, so a code can't itself start with "GIFT".
  if (s.startsWith("GIFT")) s = s.slice(4);
  if (s.length !== CODE_LENGTH || [...s].some((c) => !CODE_ALPHABET.includes(c))) return null;
  return s;
}

/** "GIFT-ABCD-EFGH-JKMN-PQRS" */
export const formatCode = (code: string) => `GIFT-${code.match(/.{4}/g)!.join("-")}`;

const hashCode = (code: string) => createHash("sha256").update(`nimbill-gift-card-v1:${code}`).digest("hex");

const DEV_KEY = "nimbill-dev-only-gift-card-key-never-use-in-production";

function key(): Buffer {
  const secret = env.GIFT_CARD_KEY_SECRET ?? (isProd ? null : DEV_KEY);
  if (!secret) throw Errors.config("GIFT_CARD_KEY_SECRET (32+ chars) must be set in production to use gift cards.");
  return createHash("sha256").update(`nimbill-gift-card-code-v1:${secret}`).digest();
}

function encryptCode(code: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const ct = Buffer.concat([c.update(code, "utf8"), c.final()]);
  return ["v1", iv, ct, c.getAuthTag()].map((p) => (typeof p === "string" ? p : p.toString("base64url"))).join(".");
}

/** The code, or null when it can't be read back (GIFT_CARD_KEY_SECRET changed). The card still works. */
function decryptCode(enc: string): string | null {
  try {
    const [v, iv, ct, tag] = enc.split(".");
    if (v !== "v1") return null;
    const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(ct, "base64url")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/** Where a card's balance can be checked. The code is in the fragment, so it never reaches a server log. */
export const giftCardPath = (code: string) => `/g#${formatCode(code)}`;

// ---------- making cards ----------

/** Lower-cased and trimmed, like clients.name_key: how a prepaid balance finds its client's invoices. */
export const clientKey = (name: string) => name.trim().toLowerCase();

async function insertCard(
  values: Omit<typeof schema.giftCards.$inferInsert, "id" | "codeHash" | "codeEnc" | "codeLast4">,
): Promise<{ card: GiftCard; code: string }> {
  const db = await getDb();
  const code = newCode();
  const [card] = await db
    .insert(schema.giftCards)
    .values({
      ...values,
      id: `${giftCardIdPrefix(values.kind)}_${newId(12)}`,
      codeHash: hashCode(code),
      codeEnc: encryptCode(code),
      codeLast4: code.slice(-4),
    })
    .returning();
  return { card, code };
}

async function merchantFor(address: string) {
  const m = await ensureMerchant(address);
  if (!m.name) throw Errors.badRequest("Add your name in Settings first, so people know who the gift card is from.");
  return m;
}

/**
 * The merchant makes a gift card without a payment in NimBill: sold for cash, a prize, a goodwill
 * gesture. It can be spent straight away.
 */
export async function issueGiftCard(
  merchantAddress: string,
  input: { amount: number; currency: string; recipientName?: string | null; message?: string | null; design?: string | null },
): Promise<{ card: GiftCard; code: string }> {
  const m = await merchantFor(merchantAddress);
  const amount = fromCents(toCents(input.amount));
  const made = await insertCard({
    merchantAddress,
    merchantName: m.name,
    kind: "gift_card",
    currency: input.currency,
    amount,
    balance: amount,
    status: "active",
    source: "issued",
    recipientName: input.recipientName || null,
    message: input.message || null,
    design: input.design || DEFAULT_GIFT_CARD_DESIGN,
    activatedAt: new Date(),
  });
  track("gift_card_issued", merchantAddress, { kind: "gift_card", source: "issued", currency: input.currency });
  return made;
}

/**
 * A visitor started buying a gift card product on the board: the card is made now, waiting for its
 * invoice to be paid (activateFundedCard switches it on). Nothing can be spent before that.
 */
export async function createBoardGiftCard(
  inv: Invoice,
  product: { id: string; design: string | null },
  gift?: { recipientName: string | null; message: string | null },
): Promise<GiftCard> {
  const { card } = await insertCard({
    merchantAddress: inv.merchantAddress,
    merchantName: inv.merchantName,
    kind: "gift_card",
    currency: inv.currency,
    amount: inv.total,
    balance: "0.00",
    status: "pending",
    source: "sold",
    fundingInvoiceId: inv.id,
    productId: product.id,
    design: product.design || DEFAULT_GIFT_CARD_DESIGN,
    recipientName: gift?.recipientName ?? null,
    message: gift?.message ?? null,
  });
  return card;
}

/**
 * Start a client's prepaid balance: an invoice for the amount, and the balance it fills once paid.
 * From then on the merchant's new invoices to that client (same name and currency) are paid from it.
 */
export async function startPrepaidBalance(
  merchantAddress: string,
  input: { clientName: string; clientEmail?: string | null; amount: number; currency: string; note?: string | null },
): Promise<{ card: GiftCard; invoice: Invoice }> {
  const m = await merchantFor(merchantAddress);
  const invoice = await createInvoice({
    merchantAddress,
    merchantName: m.name,
    merchantEvmAddress: m.evmAddress,
    clientName: input.clientName,
    clientEmail: input.clientEmail || null,
    items: [{ description: "Prepaid balance", quantity: 1, unitPrice: Number(fromCents(toCents(input.amount))) }],
    currency: input.currency,
    note: input.note || "Paid in advance. Your next invoices are paid from this balance until it runs out.",
  });
  const { card } = await insertCard({
    merchantAddress,
    merchantName: m.name,
    kind: "prepaid",
    currency: input.currency,
    amount: invoice.total,
    balance: "0.00",
    status: "pending",
    source: "sold",
    fundingInvoiceId: invoice.id,
    clientName: input.clientName,
    clientKey: clientKey(input.clientName),
    clientEmail: input.clientEmail || null,
  });
  track("prepaid_balance_started", merchantAddress, { currency: input.currency });
  return { card, invoice };
}

// ---------- reading ----------

export async function getGiftCardByCode(raw: string): Promise<GiftCard | null> {
  const code = normalizeCode(raw);
  if (!code) return null;
  const db = await getDb();
  const [card] = await db
    .select()
    .from(schema.giftCards)
    .where(eq(schema.giftCards.codeHash, hashCode(code)));
  return card ?? null;
}

/** The card an invoice buys (a gift card product, or a prepaid balance's first invoice), if it buys one. */
export async function getFundedCard(invoiceId: string): Promise<GiftCard | null> {
  const db = await getDb();
  const [card] = await db.select().from(schema.giftCards).where(eq(schema.giftCards.fundingInvoiceId, invoiceId));
  return card ?? null;
}

export type GiftCardUseView = { amount: string; status: "held" | "spent" | "released"; at: string; invoiceNumber: string | null };

/** Where each card's money went, newest first (at most `perCard` each). */
async function usesFor(cardIds: string[], perCard = 10): Promise<Map<string, GiftCardUseView[]>> {
  const out = new Map<string, GiftCardUseView[]>();
  if (!cardIds.length) return out;
  const db = await getDb();
  const rows = await db
    .select({
      cardId: schema.giftCardUses.giftCardId,
      amount: schema.giftCardUses.amount,
      status: schema.giftCardUses.status,
      createdAt: schema.giftCardUses.createdAt,
      settledAt: schema.giftCardUses.settledAt,
      invoiceNumber: schema.invoices.number,
    })
    .from(schema.giftCardUses)
    .leftJoin(schema.invoices, eq(schema.invoices.id, schema.giftCardUses.invoiceId))
    // A use that was taken off again (card removed, invoice cancelled) gave its money back: not shown.
    .where(and(inArray(schema.giftCardUses.giftCardId, cardIds), ne(schema.giftCardUses.status, "released")))
    .orderBy(desc(schema.giftCardUses.createdAt));
  for (const r of rows) {
    const list = out.get(r.cardId) ?? [];
    if (list.length >= perCard) continue;
    list.push({ amount: r.amount, status: r.status, at: (r.settledAt ?? r.createdAt).toISOString(), invoiceNumber: r.invoiceNumber });
    out.set(r.cardId, list);
  }
  return out;
}

/** A card as its holder or its merchant sees it. `code` only when asked for (it is the card). */
export function giftCardView(card: GiftCard, opts: { code?: boolean } = {}) {
  const code = opts.code ? decryptCode(card.codeEnc) : null;
  return {
    id: card.id,
    kind: card.kind,
    merchantName: card.merchantName,
    currency: card.currency,
    amount: card.amount,
    balance: card.balance,
    /** "pending": not paid for yet. An active card with a zero balance is used up. */
    status: card.status,
    source: card.source,
    recipientName: card.recipientName,
    message: card.message,
    clientName: card.clientName,
    last4: card.codeLast4,
    /** How it looks: an id from lib/gift-card-designs.ts. */
    design: card.design,
    code: code ? formatCode(code) : null,
    /** Where the balance can be checked: `/g#GIFT-…`. Null without the code. */
    path: code ? giftCardPath(code) : null,
    createdAt: card.createdAt.toISOString(),
    activatedAt: card.activatedAt?.toISOString() ?? null,
  };
}
export type GiftCardView = ReturnType<typeof giftCardView>;

/** The balance page (`/g`): what's left on a card, where it can be spent, and where it went. */
export async function checkGiftCard(raw: string) {
  const card = await getGiftCardByCode(raw);
  if (!card) return null;
  const db = await getDb();
  const [m] = await db
    .select({ tag: schema.merchants.tag })
    .from(schema.merchants)
    .where(eq(schema.merchants.address, card.merchantAddress));
  const uses = await usesFor([card.id]);
  return {
    card: giftCardView(card, { code: true }),
    /** The merchant's public board, where the card can be spent. Null when they have no tag. */
    payPath: m?.tag ? `/pay/${m.tag}` : null,
    uses: uses.get(card.id) ?? [],
  };
}
export type GiftCardCheck = NonNullable<Awaited<ReturnType<typeof checkGiftCard>>>;

/**
 * The merchant's cards: every card that can be spent or was, and prepaid balances still waiting for
 * their first payment. Gift cards a visitor started buying but never paid for are left out.
 */
export async function listGiftCards(merchantAddress: string) {
  const db = await getDb();
  const cards = await db
    .select()
    .from(schema.giftCards)
    .where(
      and(
        eq(schema.giftCards.merchantAddress, merchantAddress),
        or(eq(schema.giftCards.status, "active"), eq(schema.giftCards.kind, "prepaid")),
      ),
    )
    .orderBy(desc(schema.giftCards.createdAt))
    .limit(200);
  const uses = await usesFor(
    cards.map((c) => c.id),
    5,
  );
  return cards.map((c) => ({
    ...giftCardView(c, { code: true }),
    fundingInvoiceId: c.fundingInvoiceId,
    uses: uses.get(c.id) ?? [],
  }));
}
export type MerchantGiftCard = Awaited<ReturnType<typeof listGiftCards>>[number];

// ---------- spending ----------

async function fundsACard(invoiceId: string): Promise<boolean> {
  return !!(await getFundedCard(invoiceId));
}

async function isOnInvoice(invoiceId: string, cardId: string): Promise<boolean> {
  const db = await getDb();
  const [use] = await db
    .select({ id: schema.giftCardUses.id })
    .from(schema.giftCardUses)
    .where(
      and(
        eq(schema.giftCardUses.invoiceId, invoiceId),
        eq(schema.giftCardUses.giftCardId, cardId),
        ne(schema.giftCardUses.status, "released"),
      ),
    );
  return !!use;
}

/** Everything that stops `card` from going on `inv`, as the message to show. Null = it can go on. */
async function applyProblem(inv: Invoice, card: GiftCard): Promise<string | null> {
  if (inv.isDemo) return "Gift cards can't be used on the sample invoice.";
  if (inv.status === "paid") return "This invoice is already paid.";
  if (inv.status !== "unpaid" || isPastExpiry(inv)) return "This invoice can't be paid anymore.";
  if (await isOnInvoice(inv.id, card.id)) return "This gift card is already on this invoice.";
  if (toCents(amountDue(inv)) <= 0) return "The gift cards on this invoice already cover all of it.";
  if (card.merchantAddress !== inv.merchantAddress) return `This gift card is for ${card.merchantName}. It can only be used with them.`;
  if (card.status !== "active") return "This gift card isn't paid for yet, so it can't be used.";
  if (card.currency !== inv.currency)
    return `This gift card is in ${card.currency} and this invoice is in ${inv.currency}. Ask ${inv.merchantName} for an invoice in ${card.currency}.`;
  if (toCents(card.balance) <= 0) return "This gift card has been used up.";
  if (await fundsACard(inv.id)) return "A gift card can't pay for another gift card or prepaid balance.";
  return null;
}

/**
 * Take as much as the card has (up to what is still left to pay) off an unpaid invoice, on top of
 * any cards already on it. The card's balance, the invoice and the record of the use change in one
 * statement, so a card can never be spent twice, even by two people trying at the same moment.
 * Cards that together cover the whole invoice pay it. Returns the invoice as it is now.
 */
async function applyCard(inv: Invoice, card: GiftCard): Promise<Invoice> {
  const problem = await applyProblem(inv, card);
  if (problem) throw Errors.badRequest(problem);
  const before = toCents(inv.creditApplied);
  const cents = Math.min(toCents(card.balance), toCents(inv.total) - before);
  const amount = fromCents(cents);
  const useId = `gcu_${newId(14)}`;
  const db = await getDb();
  try {
    // Every part must change, or none: the division fails (and undoes the whole statement) when
    // another card went on or came off since `inv` was read, the invoice isn't unpaid anymore,
    // the card no longer has enough, or it is already on this invoice (the unique index).
    await db.execute(sql`
      WITH i AS (
        UPDATE invoices SET gift_card_id = coalesce(gift_card_id, ${card.id}), credit_applied = ${fromCents(before + cents)},
          gift_card_count = coalesce(gift_card_count, CASE WHEN gift_card_id IS NULL THEN 0 ELSE 1 END) + 1
        WHERE id = ${inv.id} AND status = 'unpaid' AND coalesce(credit_applied, '0')::numeric = ${fromCents(before)}::numeric
        RETURNING id
      ), c AS (
        UPDATE gift_cards SET balance = (balance::numeric - ${amount}::numeric)::text, updated_at = now()
        WHERE id = ${card.id} AND status = 'active' AND merchant_address = ${inv.merchantAddress}
          AND currency = ${inv.currency} AND balance::numeric >= ${amount}::numeric
        RETURNING id
      ), u AS (
        INSERT INTO gift_card_uses (id, gift_card_id, invoice_id, amount, status)
        SELECT ${useId}, c.id, i.id, ${amount}, 'held' FROM i, c
        RETURNING id
      )
      SELECT 1 / ((SELECT count(*) FROM i) * (SELECT count(*) FROM c) * (SELECT count(*) FROM u))::int AS ok
    `);
  } catch (e) {
    // Something changed since the checks above (another payment, the card spent elsewhere).
    const [freshInv, freshCard] = await Promise.all([getInvoice(inv.id), getGiftCardById(card.id)]);
    const now = freshInv && freshCard ? await applyProblem(freshInv, freshCard) : null;
    logger.warn("gift card not applied", { invoiceId: inv.id, error: (e as Error).message });
    throw Errors.conflict(now ?? "The gift card couldn't be added just now. Please try again.");
  }
  const coversAll = before + cents >= toCents(inv.total);
  if (!inv.isDemo) track("gift_card_used", inv.merchantAddress, { kind: card.kind, currency: inv.currency, covers_all: coversAll });
  const updated = (await getInvoice(inv.id))!;
  await recordGiftCardUsed(updated, useId);
  return coversAll ? payWithCredit(updated) : updated;
}

async function getGiftCardById(id: string): Promise<GiftCard | null> {
  const db = await getDb();
  const [card] = await db.select().from(schema.giftCards).where(eq(schema.giftCards.id, id));
  return card ?? null;
}

async function cardForCode(raw: string): Promise<GiftCard> {
  if (!normalizeCode(raw)) throw Errors.validation("That doesn't look like a gift card code. Codes look like GIFT-ABCD-EFGH-JKMN-PQRS.");
  const card = await getGiftCardByCode(raw);
  if (!card) throw Errors.notFound("No gift card has that code. Check it and try again.");
  return card;
}

/** The payer typed a gift card code on an invoice. */
export async function applyGiftCardCode(inv: Invoice, raw: string): Promise<Invoice> {
  return applyCard(inv, await cardForCode(raw));
}

/**
 * What a code would do on an invoice, so the payer sees the breakdown before anything happens. It runs
 * the same checks as using it, but holds and spends nothing.
 */
export async function previewGiftCardCode(inv: Invoice, raw: string) {
  const card = await cardForCode(raw);
  const problem = await applyProblem(inv, card);
  if (problem) throw Errors.badRequest(problem);
  const balance = toCents(card.balance);
  const due = toCents(amountDue(inv));
  const cents = Math.min(balance, due);
  return {
    kind: card.kind,
    design: card.design,
    last4: card.codeLast4,
    currency: card.currency,
    balance: card.balance,
    /** What was left to pay before this card: the total, less any cards already on the invoice. */
    due: fromCents(due),
    /** What comes off this invoice. */
    amount: fromCents(cents),
    leftToPay: fromCents(due - cents),
    /** What stays on the card afterwards. */
    balanceAfter: fromCents(balance - cents),
    coversAll: cents >= due,
  };
}
export type GiftCardPreview = Awaited<ReturnType<typeof previewGiftCardCode>>;

/** A gift card covers the whole invoice: it's paid, with no transaction. */
async function payWithCredit(inv: Invoice): Promise<Invoice> {
  const db = await getDb();
  const [paid] = await db
    .update(schema.invoices)
    .set({ status: "paid", paidAt: new Date() })
    .where(
      and(
        eq(schema.invoices.id, inv.id),
        eq(schema.invoices.status, "unpaid"),
        sql`coalesce(${schema.invoices.creditApplied}, '0')::numeric >= ${schema.invoices.total}::numeric`,
      ),
    )
    .returning();
  if (!paid) return (await getInvoice(inv.id)) ?? inv;
  track("invoice_paid", paid.merchantAddress, {
    asset: "gift_card",
    via: "gift_card",
    currency: paid.currency,
    kind: invoiceKind(paid),
    amount_usd: null,
    minutes_to_pay: null,
  });
  return afterPaid(paid, paid.creditApplied ?? "0");
}

/**
 * Take a gift card off an unpaid invoice: its money goes back on the card. `useId` (from
 * invoiceGiftCards) picks one card and leaves the others on; without it every card comes off.
 */
export async function removeGiftCard(inv: Invoice, useId?: string): Promise<Invoice> {
  if (inv.status !== "unpaid") throw Errors.badRequest("A gift card can only be taken off an invoice that isn't paid yet.");
  if (!inv.giftCardId) return inv;
  let removed: boolean;
  try {
    removed = useId ? await releaseUse(inv.id, useId) : await releaseCredit(inv.id, "unpaid");
  } catch (e) {
    logger.warn("gift card not removed", { invoiceId: inv.id, error: (e as Error).message });
    throw Errors.conflict("The gift card couldn't be taken off just now. Please try again.");
  }
  if (removed) track("gift_card_removed", inv.merchantAddress, { currency: inv.currency });
  return (await getInvoice(inv.id)) ?? inv;
}

/** The cards on an invoice, in the order they went on, with what each takes off. */
export async function invoiceGiftCards(invoiceId: string) {
  const db = await getDb();
  const rows = await db
    .select({
      id: schema.giftCardUses.id,
      kind: schema.giftCards.kind,
      design: schema.giftCards.design,
      last4: schema.giftCards.codeLast4,
      amount: schema.giftCardUses.amount,
      status: schema.giftCardUses.status,
    })
    .from(schema.giftCardUses)
    .innerJoin(schema.giftCards, eq(schema.giftCards.id, schema.giftCardUses.giftCardId))
    .where(and(eq(schema.giftCardUses.invoiceId, invoiceId), ne(schema.giftCardUses.status, "released")))
    .orderBy(asc(schema.giftCardUses.createdAt), asc(schema.giftCardUses.id));
  /** `id`: what removeGiftCard takes to take this one card off again. */
  return rows.map((r) => ({ ...r, status: r.status as "held" | "spent" }));
}
export type InvoiceGiftCard = Awaited<ReturnType<typeof invoiceGiftCards>>[number];

/**
 * A merchant's new invoice to a client with a prepaid balance (same name, same currency) is paid from
 * it first. Best effort: an invoice that can't use it stays as it is, to be paid as usual.
 */
export async function applyPrepaidIfAny(inv: Invoice): Promise<Invoice> {
  if (inv.status !== "unpaid" || inv.isDemo || inv.source !== "direct" || inv.giftCardId) return inv;
  const db = await getDb();
  const [card] = await db
    .select()
    .from(schema.giftCards)
    .where(
      and(
        eq(schema.giftCards.merchantAddress, inv.merchantAddress),
        eq(schema.giftCards.kind, "prepaid"),
        eq(schema.giftCards.status, "active"),
        eq(schema.giftCards.clientKey, clientKey(inv.clientName)),
        eq(schema.giftCards.currency, inv.currency),
        gt(sql`${schema.giftCards.balance}::numeric`, 0),
      ),
    )
    .orderBy(asc(schema.giftCards.createdAt))
    .limit(1);
  if (!card || card.fundingInvoiceId === inv.id) return inv;
  try {
    return await applyCard(inv, card);
  } catch (e) {
    logger.warn("prepaid balance not used", { invoiceId: inv.id, error: (e as Error).message });
    return (await getInvoice(inv.id)) ?? inv;
  }
}

/** What a merchant's clients still have on prepaid balances, by client key and currency. For the New invoice form. */
export async function prepaidBalances(merchantAddress: string) {
  const db = await getDb();
  const rows = await db
    .select({
      clientName: schema.giftCards.clientName,
      currency: schema.giftCards.currency,
      balance: sql<string>`sum(${schema.giftCards.balance}::numeric)::text`,
    })
    .from(schema.giftCards)
    .where(
      and(
        eq(schema.giftCards.merchantAddress, merchantAddress),
        eq(schema.giftCards.kind, "prepaid" satisfies GiftCardKind),
        eq(schema.giftCards.status, "active"),
      ),
    )
    .groupBy(schema.giftCards.clientKey, schema.giftCards.clientName, schema.giftCards.currency);
  return rows.filter((r) => toCents(r.balance) > 0).map((r) => ({ ...r, balance: fromCents(toCents(r.balance)) }));
}
