import { handle, json } from "@/lib/api";
import { requireSessionAddress } from "@/lib/auth";
import { giftCardView, issueGiftCard, listGiftCards, prepaidBalances, startPrepaidBalance } from "@/lib/gift-cards";
import { publicInvoice } from "@/lib/invoices";
import { NewGiftCardBody } from "@/lib/schemas";

// The merchant's gift cards and prepaid balances, and what clients still have prepaid.
export const GET = handle(async () => {
  const address = await requireSessionAddress();
  const [cards, prepaid] = await Promise.all([listGiftCards(address), prepaidBalances(address)]);
  return json({ cards, prepaid });
});

// Make one: a gift card the merchant hands out themselves (usable straight away), or a client's
// prepaid balance (an invoice for the amount; the balance fills once it's paid).
export const POST = handle(async (req: Request) => {
  const address = await requireSessionAddress();
  const body = NewGiftCardBody.parse(await req.json());
  if (body.kind === "gift_card") {
    const { card } = await issueGiftCard(address, body);
    return json({ card: giftCardView(card, { code: true }), invoice: null }, 201);
  }
  const { card, invoice } = await startPrepaidBalance(address, body);
  return json({ card: giftCardView(card, { code: true }), invoice: publicInvoice(invoice) }, 201);
});
