import type { NextRequest } from "next/server";
import { handle, json } from "@/lib/api";
import { Errors } from "@/lib/errors";
import { applyGiftCardCode, invoiceGiftCards, previewGiftCardCode, removeGiftCard } from "@/lib/gift-cards";
import { getInvoice, publicInvoice } from "@/lib/invoices";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { GiftCardApplyBody } from "@/lib/schemas";

// The payer puts gift card (or prepaid balance) codes on an invoice, one at a time: each takes as
// much as it has, up to what is still left, off the total, and only the rest is paid on-chain. Cards
// that cover everything pay the invoice. Anyone with the invoice link may do this, like paying it.
// With `preview: true` nothing changes: the answer is only what the card would take off, so the
// payer can confirm first.

/** Codes tried (previews too) are counted per IP, so codes can't be guessed by trying many. */
const TRIES_PER_IP_PER_MIN = 10;

// The cards on the invoice, with what each takes off. Never the codes.
export const GET = handle(async (_req: NextRequest, ctx: RouteContext<"/api/invoices/[id]/gift-card">) => {
  const { id } = await ctx.params;
  const inv = await getInvoice(id);
  if (!inv) throw Errors.notFound("Invoice not found.");
  return json({ cards: await invoiceGiftCards(inv.id) });
});

export const POST = handle(async (req: NextRequest, ctx: RouteContext<"/api/invoices/[id]/gift-card">) => {
  rateLimit(`gift-card-apply:${clientIp(req.headers)}`, TRIES_PER_IP_PER_MIN, 60_000, "Too many tries. Wait a minute and try again.");
  const { id } = await ctx.params;
  const { code, preview } = GiftCardApplyBody.parse(await req.json());
  const inv = await getInvoice(id);
  if (!inv) throw Errors.notFound("Invoice not found.");
  if (preview) return json({ preview: await previewGiftCardCode(inv, code) });
  const updated = await applyGiftCardCode(inv, code);
  return json({ invoice: publicInvoice(updated), cards: await invoiceGiftCards(inv.id) });
});

// Take a card off again (only while unpaid): its money goes back on the card. `?card=<id>` (an id
// from GET) takes off just that one; without it, every card comes off.
export const DELETE = handle(async (req: NextRequest, ctx: RouteContext<"/api/invoices/[id]/gift-card">) => {
  const { id } = await ctx.params;
  const inv = await getInvoice(id);
  if (!inv) throw Errors.notFound("Invoice not found.");
  const card = req.nextUrl.searchParams.get("card") || undefined;
  const updated = await removeGiftCard(inv, card);
  return json({ invoice: publicInvoice(updated), cards: await invoiceGiftCards(inv.id) });
});
