import type { NextRequest } from "next/server";
import { handle, json } from "@/lib/api";
import { track } from "@/lib/analytics";
import { Errors } from "@/lib/errors";
import { getRecurringInvoice, unsubscribeRecurringSchedule, verifyUnsubscribeToken } from "@/lib/recurring";
import { RecurringUnsubscribeBody } from "@/lib/schemas";

function publicScheduleForUnsubscribe(rec: NonNullable<Awaited<ReturnType<typeof getRecurringInvoice>>>) {
  return {
    id: rec.id,
    merchantName: rec.merchantName,
    clientName: rec.clientName,
    currency: rec.currency,
    total: rec.total,
    interval: rec.interval,
    status: rec.status,
    cancelledBy: rec.cancelledBy ?? null,
    lastInvoiceId: rec.lastInvoiceId,
  };
}

export const GET = handle(async (req: NextRequest, ctx: RouteContext<"/api/recurring/[id]/unsubscribe">) => {
  const { id } = await ctx.params;
  const token = req.nextUrl.searchParams.get("token") ?? "";
  if (!verifyUnsubscribeToken(id, token)) {
    throw Errors.forbidden("This unsubscribe link is invalid.");
  }
  const rec = await getRecurringInvoice(id);
  if (!rec) throw Errors.notFound("Recurring schedule not found.");
  return json({ recurring: publicScheduleForUnsubscribe(rec) });
});

// Two callers: the unsubscribe page (JSON body with the token), and mail apps' own "Unsubscribe"
// button from the recurring email's List-Unsubscribe header (RFC 8058 one-click: a form POST with
// the token in the URL, see lib/emails/recurring.tsx).
export const POST = handle(async (req: NextRequest, ctx: RouteContext<"/api/recurring/[id]/unsubscribe">) => {
  const { id } = await ctx.params;
  const oneClick = req.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded");
  const { token } = RecurringUnsubscribeBody.parse(oneClick ? { token: req.nextUrl.searchParams.get("token") ?? "" } : await req.json());
  const { recurring, alreadyCancelled } = await unsubscribeRecurringSchedule(id, token);
  if (!alreadyCancelled) track("recurring_client_unsubscribed", recurring.merchantAddress, { interval: recurring.interval });
  return json({
    recurring: publicScheduleForUnsubscribe(recurring),
    alreadyCancelled,
  });
});
