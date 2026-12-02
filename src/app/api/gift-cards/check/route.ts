import type { NextRequest } from "next/server";
import { handle, json } from "@/lib/api";
import { corsPreflight, withCors } from "@/lib/cors";
import { Errors } from "@/lib/errors";
import { checkGiftCard, normalizeCode } from "@/lib/gift-cards";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { GiftCardCodeBody } from "@/lib/schemas";

// Public: what's left on a gift card or prepaid balance, where it can be spent and where it went.
// The code travels in the body (never the URL), and lookups are limited per IP so codes can't be
// guessed. Open to other sites (CORS), for agents.
const CHECKS_PER_IP_PER_MIN = 20;

export const OPTIONS = corsPreflight(["POST"]);
export const POST = withCors(
  ["POST"],
  handle(async (req: NextRequest) => {
    rateLimit(`gift-card-check:${clientIp(req.headers)}`, CHECKS_PER_IP_PER_MIN, 60_000, "Too many tries. Wait a minute and try again.");
    const { code } = GiftCardCodeBody.parse(await req.json());
    if (!normalizeCode(code)) throw Errors.validation("That doesn't look like a gift card code. Codes look like GIFT-ABCD-EFGH-JKMN-PQRS.");
    const found = await checkGiftCard(code);
    if (!found) throw Errors.notFound("No gift card has that code. Check it and try again.");
    return json(found);
  }),
);
