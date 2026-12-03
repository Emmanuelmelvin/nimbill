// Checks gift cards and prepaid balances: codes, putting a card on an invoice (part or all of it),
// taking it off, a card never spent twice (also by two payers at the same moment), what gives the
// money back (cancel, expiry), a payment that locked its price before the card went on, cards bought
// on the board, prepaid balances paying new invoices, and that earnings count the money only once.
// Runs against an in-memory PGlite, never .data or a real database, and sends no email.
// Run: bun test tests/gift-cards.test.ts
import { test } from "bun:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import * as schema from "../src/lib/db/schema.ts";
import { memoryDb } from "./memory-db.ts";

memoryDb();

const { getDb } = await import("../src/lib/db/index.ts");
const gc = await import("../src/lib/gift-cards.ts");
const { afterPaid, cancelInvoice, createInvoice, getInvoice, publicInvoice, quoteFitsCredit } = await import("../src/lib/invoices.ts");
const { amountDue, releaseCredit } = await import("../src/lib/gift-card-ledger.ts");
const { invoiceUsd } = await import("../src/lib/ledger.ts");

const db = await getDb();
const merchant = "NQ00 GIFT 0000 0000 0000 0000 0000 0000 0001";
const other = "NQ00 GIFT 0000 0000 0000 0000 0000 0000 0002";
await db.insert(schema.merchants).values([
  { address: merchant, name: "Lola's Kitchen" },
  { address: other, name: "Someone else" },
]);

const invoice = (total: number, v: { currency?: string; clientName?: string; merchantAddress?: string } = {}) =>
  createInvoice({
    merchantAddress: v.merchantAddress ?? merchant,
    merchantName: "Lola's Kitchen",
    clientName: v.clientName ?? "Amaka",
    items: [{ description: "Dinner", quantity: 1, unitPrice: total }],
    currency: v.currency ?? "NGN",
  });
const card = async (id: string) => (await db.select().from(schema.giftCards).where(eq(schema.giftCards.id, id)))[0];
const uses = (id: string) => db.select().from(schema.giftCardUses).where(eq(schema.giftCardUses.giftCardId, id));
const fresh = async (id: string) => (await getInvoice(id))!;
/** The invoice paid in coins, as markPaid records it, with a price locked while `locked` was taken off. */
async function payInCoins(id: string, locked: string) {
  const [paid] = await db
    .update(schema.invoices)
    .set({
      status: "paid",
      paidAsset: "NIM",
      paidAmount: "100000",
      paidRate: "1",
      paidTxHash: `tx_${id}`,
      paidFrom: "NQ..",
      paidAt: new Date(),
    })
    .where(eq(schema.invoices.id, id))
    .returning();
  return afterPaid(paid, locked);
}

test("codes: typed in any case, with or without dashes; anything else is refused", async () => {
  const { card: c, code } = await gc.issueGiftCard(merchant, { amount: 1000, currency: "NGN" });
  const pretty = gc.formatCode(code);
  assert.match(pretty, /^GIFT-[2-9A-HJKMNP-Z]{4}(-[2-9A-HJKMNP-Z]{4}){3}$/);
  assert.equal((await gc.getGiftCardByCode(pretty))?.id, c.id);
  assert.equal((await gc.getGiftCardByCode(` ${code.toLowerCase().match(/.{4}/g)!.join(" ")} `))?.id, c.id);
  assert.equal(gc.normalizeCode("GIFT-1234"), null);
  assert.equal(await gc.getGiftCardByCode("GIFT-AAAA-AAAA-AAAA-AAAA"), null);
  // Stored scrambled: neither the code nor its hash input is in the row.
  const row = await card(c.id);
  assert.ok(!row.codeEnc.includes(code) && row.codeHash !== code);
  assert.equal(gc.giftCardView(row, { code: true }).code, pretty);
  assert.equal(gc.giftCardView(row).code, null);
});

test("part of an invoice, then taken off: the money goes back on the card", async () => {
  const { card: c, code } = await gc.issueGiftCard(merchant, { amount: 3000, currency: "NGN" });
  const inv = await invoice(5000);
  const on = await gc.applyGiftCardCode(inv, code);
  assert.equal(on.status, "unpaid");
  assert.equal(on.creditApplied, "3000.00");
  assert.equal(amountDue(on), "2000.00");
  assert.deepEqual(publicInvoice(on).credit, { amount: "3000.00", kind: "gift_card", count: 1 });
  assert.equal((await card(c.id)).balance, "0.00");
  await assert.rejects(gc.applyGiftCardCode(on, code), /already on this invoice/);

  const off = await gc.removeGiftCard(on);
  assert.equal(off.giftCardId, null);
  assert.equal(off.creditApplied, null);
  assert.equal((await card(c.id)).balance, "3000.00");
  assert.deepEqual(
    (await uses(c.id)).map((u) => u.status),
    ["released"],
  );
});

test("a preview shows the breakdown and changes nothing; it refuses what using it would", async () => {
  const { card: c, code } = await gc.issueGiftCard(merchant, { amount: 10000, currency: "NGN" });
  const inv = await invoice(4000);
  const p = await gc.previewGiftCardCode(inv, code);
  assert.deepEqual([p.amount, p.leftToPay, p.balanceAfter, p.coversAll, p.balance], ["4000.00", "0.00", "6000.00", true, "10000.00"]);
  const part = await gc.previewGiftCardCode(await invoice(15000), code);
  assert.deepEqual([part.amount, part.leftToPay, part.balanceAfter, part.coversAll], ["10000.00", "5000.00", "0.00", false]);
  assert.equal((await card(c.id)).balance, "10000.00");
  assert.equal((await fresh(inv.id)).status, "unpaid");
  assert.equal((await fresh(inv.id)).giftCardId, null);
  assert.equal((await uses(c.id)).length, 0);
  await assert.rejects(gc.previewGiftCardCode(await invoice(500, { currency: "USD" }), code), /is in NGN/);
  await assert.rejects(gc.previewGiftCardCode(inv, "GIFT-AAAA-AAAA-AAAA-AAAA"), /No gift card has that code/);
});

test("a card that covers everything pays the invoice, with no coins and a balance left over", async () => {
  const { card: c, code } = await gc.issueGiftCard(merchant, { amount: 10000, currency: "NGN" });
  const paid = await gc.applyGiftCardCode(await invoice(4000), code);
  assert.equal(paid.status, "paid");
  assert.ok(paid.paidAt);
  assert.equal(paid.paidAsset, null);
  const view = publicInvoice(paid);
  assert.equal(view.payment, null);
  assert.equal(view.amountDue, "0.00");
  assert.equal((await card(c.id)).balance, "6000.00");
  assert.deepEqual(
    (await uses(c.id)).map((u) => [u.status, u.amount]),
    [["spent", "4000.00"]],
  );
  // The money came in when the card was made or bought, so this invoice adds nothing to earnings.
  assert.equal(invoiceUsd(paid, null), 0);
  // And it can't be taken off a paid invoice.
  await assert.rejects(gc.removeGiftCard(paid), /isn't paid yet/);
});

test("two payers using one card at the same moment: only one gets the balance", async () => {
  const { card: c, code } = await gc.issueGiftCard(merchant, { amount: 2500, currency: "NGN" });
  const [a, b] = await Promise.all([invoice(2500), invoice(2500)]);
  const results = await Promise.allSettled([gc.applyGiftCardCode(a, code), gc.applyGiftCardCode(b, code)]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const failed = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
  assert.match((failed.reason as Error).message, /used up|couldn't be added/);
  assert.equal((await card(c.id)).balance, "0.00");
  const paid = [await fresh(a.id), await fresh(b.id)].filter((i) => i.status === "paid");
  assert.equal(paid.length, 1);
  assert.equal((await uses(c.id)).length, 1);
});

test("what can't go on an invoice: another business, another currency, unpaid cards, card for a card", async () => {
  const { code } = await gc.issueGiftCard(merchant, { amount: 500, currency: "NGN" });
  await assert.rejects(gc.applyGiftCardCode(await invoice(500, { merchantAddress: other }), code), /only be used with them/);
  await assert.rejects(gc.applyGiftCardCode(await invoice(500, { currency: "USD" }), code), /is in NGN/);

  // A gift card bought on the board, not paid for yet.
  const buy = await invoice(2000);
  const pending = await gc.createBoardGiftCard(buy, { id: "prod1", design: "ocean" });
  const pendingCode = gc.giftCardView(pending, { code: true }).code!;
  await assert.rejects(gc.applyGiftCardCode(await invoice(100), pendingCode), /isn't paid for yet/);
  // …and that invoice can't be paid with another card.
  await assert.rejects(gc.applyGiftCardCode(buy, code), /can't pay for another gift card/);
});

test("a cancelled or expired invoice gives the card its money back", async () => {
  const { card: c, code } = await gc.issueGiftCard(merchant, { amount: 1000, currency: "NGN" });
  const inv = await gc.applyGiftCardCode(await invoice(3000), code);
  assert.equal((await card(c.id)).balance, "0.00");
  assert.ok(await cancelInvoice(inv.id, merchant));
  assert.equal((await card(c.id)).balance, "1000.00");
  assert.equal((await fresh(inv.id)).creditApplied, null);

  const inv2 = await gc.applyGiftCardCode(await invoice(3000), code);
  await db.update(schema.invoices).set({ status: "expired" }).where(eq(schema.invoices.id, inv2.id));
  assert.ok(await releaseCredit(inv2.id, "closed"));
  assert.ok(!(await releaseCredit(inv2.id, "closed"))); // only once
  assert.equal((await card(c.id)).balance, "1000.00");
});

test("paid in coins with the card on: the card's part is spent", async () => {
  const { card: c, code } = await gc.issueGiftCard(merchant, { amount: 1500, currency: "NGN" });
  const inv = await gc.applyGiftCardCode(await invoice(4000), code);
  // The price was locked for the 2500 left, with the card's 1500 off.
  assert.ok(quoteFitsCredit({ credit: "1500.00" }, inv));
  const paid = await payInCoins(inv.id, "1500.00");
  assert.equal(paid.creditApplied, "1500.00");
  assert.equal((await card(c.id)).balance, "0.00");
  assert.deepEqual(
    (await uses(c.id)).map((u) => [u.status, u.amount]),
    [["spent", "1500.00"]],
  );
});

test("a price locked before the card went on: the payment covered it, so the card keeps its money", async () => {
  const { card: c, code } = await gc.issueGiftCard(merchant, { amount: 1500, currency: "NGN" });
  const inv = await invoice(4000);
  // Price locked for the full 4000 (no card), then the card goes on, then the payment lands.
  const withCard = await gc.applyGiftCardCode(inv, code);
  assert.equal((await card(c.id)).balance, "0.00");
  const paid = await payInCoins(withCard.id, "0");
  assert.equal(paid.creditApplied, null);
  assert.equal(paid.giftCardId, null);
  assert.equal((await card(c.id)).balance, "1500.00");
  assert.deepEqual(
    (await uses(c.id)).map((u) => u.status),
    ["released"],
  );
});

test("a price locked with the card on can't pay once the card came off", () => {
  // markPaid checks this in the same update; here is the rule itself.
  assert.equal(quoteFitsCredit({ credit: "1500.00" }, { creditApplied: null }), false);
  assert.equal(quoteFitsCredit({ credit: "1500.00" }, { creditApplied: "1000.00" }), false);
  assert.equal(quoteFitsCredit({ credit: "0" }, { creditApplied: "1000.00" }), true);
});

test("a gift card bought on the board works once its invoice is paid, worth what was paid", async () => {
  const buy = await invoice(7500);
  const pending = await gc.createBoardGiftCard(buy, { id: "prod2", design: "berry" }, { recipientName: "Tunde", message: "Enjoy!" });
  assert.equal(pending.status, "pending");
  assert.equal(pending.balance, "0.00");
  await payInCoins(buy.id, "0");
  const active = await card(pending.id);
  assert.equal(active.status, "active");
  assert.equal(active.balance, "7500.00");
  assert.equal(active.recipientName, "Tunde");
  assert.equal(active.design, "berry");
  // The balance page shows it, with the code.
  const checked = await gc.checkGiftCard(gc.giftCardView(active, { code: true }).code!);
  assert.equal(checked?.card.balance, "7500.00");
  assert.equal(checked?.card.message, "Enjoy!");
});

test("prepaid balance: paid in advance, then new invoices to that client are paid from it", async () => {
  const { card: pb, invoice: funding } = await gc.startPrepaidBalance(merchant, { clientName: "Acme Ltd", amount: 1000, currency: "USD" });
  assert.equal(pb.kind, "prepaid");
  assert.ok(pb.id.startsWith("pb_"));
  // Not paid yet: nothing to use.
  const early = await gc.applyPrepaidIfAny(await invoice(100, { clientName: "Acme Ltd", currency: "USD" }));
  assert.equal(early.giftCardId, null);

  await payInCoins(funding.id, "0");
  assert.equal((await card(pb.id)).balance, "1000.00");

  // Same client (any case), same currency: paid from the balance, part or all.
  const part = await gc.applyPrepaidIfAny(await invoice(400, { clientName: "  acme ltd ", currency: "USD" }));
  assert.equal(part.status, "paid");
  assert.deepEqual(publicInvoice(part).credit, { amount: "400.00", kind: "prepaid", count: 1 });
  const rest = await gc.applyPrepaidIfAny(await invoice(900, { clientName: "Acme Ltd", currency: "USD" }));
  assert.equal(rest.status, "unpaid");
  assert.equal(amountDue(rest), "300.00");
  assert.equal((await card(pb.id)).balance, "0.00");

  // Another client or currency doesn't touch it.
  const otherClient = await gc.applyPrepaidIfAny(await invoice(50, { clientName: "Globex", currency: "USD" }));
  assert.equal(otherClient.giftCardId, null);
  const listed = await gc.prepaidBalances(merchant);
  assert.ok(!listed.some((p) => p.clientName === "Acme Ltd")); // used up

  // The merchant takes it off one invoice: the money is back for the next.
  await gc.removeGiftCard(rest);
  assert.equal((await card(pb.id)).balance, "600.00");
  assert.deepEqual(
    (await gc.prepaidBalances(merchant)).find((p) => p.clientName === "Acme Ltd"),
    { clientName: "Acme Ltd", currency: "USD", balance: "600.00" },
  );
});

test("the merchant's list has active cards and prepaid balances, with codes and uses", async () => {
  const { code } = await gc.issueGiftCard(merchant, { amount: 700, currency: "NGN" });
  await gc.applyGiftCardCode(await invoice(1000), code);
  const list = await gc.listGiftCards(merchant);
  assert.ok(list.length > 0);
  assert.ok(list.every((c) => c.status === "active" || c.kind === "prepaid"));
  assert.ok(list.every((c) => c.code?.startsWith("GIFT-")));
  assert.ok(list.some((c) => c.uses.length > 0));
  assert.ok(!(await gc.listGiftCards(other)).length);
});

test("several cards on one invoice: each takes what it can off what's left; any one can come off", async () => {
  const a = await gc.issueGiftCard(merchant, { amount: 1000, currency: "NGN" });
  const b = await gc.issueGiftCard(merchant, { amount: 2500, currency: "NGN" });
  const c = await gc.issueGiftCard(merchant, { amount: 9000, currency: "NGN" });
  const inv = await invoice(5000);

  const one = await gc.applyGiftCardCode(inv, a.code);
  assert.equal(one.creditApplied, "1000.00");
  const p = await gc.previewGiftCardCode(one, b.code);
  assert.deepEqual([p.due, p.amount, p.leftToPay, p.coversAll], ["4000.00", "2500.00", "1500.00", false]);
  const two = await gc.applyGiftCardCode(one, b.code);
  assert.equal(two.status, "unpaid");
  assert.equal(two.creditApplied, "3500.00");
  assert.equal(two.giftCardId, a.card.id);
  assert.equal(two.giftCardCount, 2);
  assert.deepEqual(publicInvoice(two).credit, { amount: "3500.00", kind: "gift_card", count: 2 });
  assert.equal(amountDue(two), "1500.00");
  await assert.rejects(gc.applyGiftCardCode(two, b.code), /already on this invoice/);
  // An out-of-date copy of the invoice can't put a card on over the others.
  await assert.rejects(gc.applyGiftCardCode(one, c.code), /couldn't be added|already/);
  assert.equal((await card(c.card.id)).balance, "9000.00");

  const listed = await gc.invoiceGiftCards(inv.id);
  assert.deepEqual(
    listed.map((x) => [x.last4, x.amount]),
    [
      [a.card.codeLast4, "1000.00"],
      [b.card.codeLast4, "2500.00"],
    ],
  );

  // Take the first one off: the second stays on, and becomes the invoice's card.
  const less = await gc.removeGiftCard(two, listed[0].id);
  assert.equal(less.creditApplied, "2500.00");
  assert.equal(less.giftCardId, b.card.id);
  assert.equal(less.giftCardCount, 1);
  assert.equal((await card(a.card.id)).balance, "1000.00");
  assert.equal((await card(b.card.id)).balance, "0.00");
  assert.equal(await (await import("../src/lib/gift-card-ledger.ts")).releaseUse(inv.id, listed[0].id), false); // only once

  // The third card covers the rest and pays it, keeping what it didn't need.
  const paid = await gc.applyGiftCardCode(less, c.code);
  assert.equal(paid.status, "paid");
  assert.equal(paid.creditApplied, "5000.00");
  assert.equal(paid.giftCardCount, 2);
  assert.equal((await card(c.card.id)).balance, "6500.00");
  assert.deepEqual(
    (await gc.invoiceGiftCards(inv.id)).map((x) => [x.last4, x.amount, x.status]),
    [
      [b.card.codeLast4, "2500.00", "spent"],
      [c.card.codeLast4, "2500.00", "spent"],
    ],
  );
  await assert.rejects(gc.applyGiftCardCode(paid, a.code), /already paid/);
});

test("several cards: cancelling gives every card its money back; removing all takes them all off", async () => {
  const a = await gc.issueGiftCard(merchant, { amount: 300, currency: "NGN" });
  const b = await gc.issueGiftCard(merchant, { amount: 400, currency: "NGN" });
  let inv = await gc.applyGiftCardCode(await invoice(2000), a.code);
  inv = await gc.applyGiftCardCode(inv, b.code);
  assert.ok(await cancelInvoice(inv.id, merchant));
  assert.equal((await card(a.card.id)).balance, "300.00");
  assert.equal((await card(b.card.id)).balance, "400.00");

  let again = await gc.applyGiftCardCode(await invoice(2000), a.code);
  again = await gc.applyGiftCardCode(again, b.code);
  const off = await gc.removeGiftCard(again);
  assert.equal(off.creditApplied, null);
  assert.equal(off.giftCardId, null);
  assert.equal(off.giftCardCount, null);
  assert.equal((await card(a.card.id)).balance, "300.00");
  assert.equal((await card(b.card.id)).balance, "400.00");
});

test("several cards, a price locked after the first: the payment covered the second, so it keeps its money", async () => {
  const a = await gc.issueGiftCard(merchant, { amount: 1000, currency: "NGN" });
  const b = await gc.issueGiftCard(merchant, { amount: 1500, currency: "NGN" });
  const withA = await gc.applyGiftCardCode(await invoice(4000), a.code);
  // Price locked for the 3000 left with card A's 1000 off; then card B goes on; then the payment lands.
  const withBoth = await gc.applyGiftCardCode(withA, b.code);
  const paid = await payInCoins(withBoth.id, "1000.00");
  assert.equal(paid.creditApplied, "1000.00");
  assert.equal(paid.giftCardId, a.card.id);
  assert.equal(paid.giftCardCount, 1);
  assert.equal((await card(a.card.id)).balance, "0.00");
  assert.equal((await card(b.card.id)).balance, "1500.00");
  assert.deepEqual(
    (await uses(a.card.id)).map((u) => [u.status, u.amount]),
    [["spent", "1000.00"]],
  );
  assert.deepEqual(
    (await uses(b.card.id)).map((u) => u.status),
    ["released"],
  );
});

test("receipts and emails say 'gift cards' when several paid, 'a gift card' when one did", async () => {
  const { paidEmail, payerReceiptEmail } = await import("../src/lib/emails/index.ts");
  const { buildReceiptPdf } = await import("../src/lib/receipt-pdf.ts");
  const { creditName } = await import("../src/lib/gift-card-names.ts");
  assert.deepEqual(creditName("gift_card", null), { name: "gift card", a: "a gift card", plural: false });
  assert.deepEqual(creditName("gift_card", 3), { name: "gift cards", a: "gift cards", plural: true });
  assert.equal(creditName("prepaid", 2).a, "a prepaid balance and gift card");
  assert.equal(creditName("prepaid", 3).a, "a prepaid balance and gift cards");

  const a = await gc.issueGiftCard(merchant, { amount: 600, currency: "NGN" });
  const b = await gc.issueGiftCard(merchant, { amount: 600, currency: "NGN" });
  const paid = await gc.applyGiftCardCode(await gc.applyGiftCardCode(await invoice(1000), a.code), b.code);
  assert.equal(paid.status, "paid");
  const merchantMail = await paidEmail(paid);
  assert.match(merchantMail.text, /came off gift cards you issued/);
  assert.match(merchantMail.text, /The gift cards covered all of it.*when the cards were bought/);
  assert.match((await payerReceiptEmail(paid)).text, /was paid with your gift cards/);
  const pdf = buildReceiptPdf(paid).toString("latin1");
  assert.ok(pdf.includes("Paid in full with gift cards from"));
  assert.ok(!pdf.includes("with a gift card"));

  const c = await gc.issueGiftCard(merchant, { amount: 2000, currency: "NGN" });
  const one = await gc.applyGiftCardCode(await invoice(1000), c.code);
  assert.match((await paidEmail(one)).text, /came off a gift card you issued/);
  assert.ok(buildReceiptPdf(one).toString("latin1").includes("Paid in full with a gift card from"));
});

test("webhooks: invoice.gift_card_used once for each card, each with that card's part", async () => {
  const { saveEndpoint, recordGiftCardUsed } = await import("../src/lib/webhooks.ts");
  const { buildPayload } = await import("../src/lib/webhook-delivery.ts");
  const { endpoint } = await saveEndpoint(merchant, { url: "https://shop.example.com/hook" });
  const a = await gc.issueGiftCard(merchant, { amount: 1000, currency: "NGN" });
  const b = await gc.issueGiftCard(merchant, { amount: 1500, currency: "NGN" });
  const c = await gc.issueGiftCard(merchant, { amount: 9000, currency: "NGN" });
  const store = await invoice(5000);
  await db.update(schema.invoices).set({ integrationId: endpoint.id }).where(eq(schema.invoices.id, store.id));
  let inv = await fresh(store.id);
  for (const x of [a, b, c]) inv = await gc.applyGiftCardCode(inv, x.code);
  assert.equal(inv.status, "paid");

  const events = async () =>
    (await db.select().from(schema.webhookEvents).where(eq(schema.webhookEvents.invoiceId, store.id)))
      .filter((e) => e.type === "invoice.gift_card_used")
      .sort((x, y) => x.createdAt.getTime() - y.createdAt.getTime() || x.id.localeCompare(y.id));
  const sent = await events();
  assert.equal(sent.length, 3);
  const payloads = await Promise.all(sent.map((e) => buildPayload(e)));
  const byCard = new Map(payloads.map((p) => [p!.data.giftCard!.cardId, p!.data.giftCard!]));
  assert.deepEqual(
    [a, b, c].map((x) => [byCard.get(x.card.id)?.amount, byCard.get(x.card.id)?.last4, byCard.get(x.card.id)?.status]),
    [
      ["1000.00", a.card.codeLast4, "spent"],
      ["1500.00", b.card.codeLast4, "spent"],
      ["2500.00", c.card.codeLast4, "spent"],
    ],
  );
  assert.deepEqual(payloads[0]!.data.invoice.giftCard, { amount: "5000.00", kind: "gift_card", count: 3 });

  // The same card use is never queued twice.
  await recordGiftCardUsed(inv, sent[0].giftCardUseId!);
  assert.equal((await events()).length, 3);
  // The invoice.paid that follows is still sent once per invoice.
  const paid = (await db.select().from(schema.webhookEvents).where(eq(schema.webhookEvents.invoiceId, store.id))).filter(
    (e) => e.type === "invoice.paid",
  );
  assert.equal(paid.length, 1);
});
