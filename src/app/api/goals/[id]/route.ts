import type { NextRequest } from "next/server";
import { handle, json } from "@/lib/api";
import { track } from "@/lib/analytics";
import { requireSessionAddress } from "@/lib/auth";
import { deleteGoal, publicGoal, updateGoal } from "@/lib/ledger";
import { GoalBody } from "@/lib/schemas";

// Edit a goal (owner only).
export const POST = handle(async (req: NextRequest, ctx: RouteContext<"/api/goals/[id]">) => {
  const { id } = await ctx.params;
  const address = await requireSessionAddress();
  const { today, ...input } = GoalBody.parse(await req.json());
  const goal = await updateGoal(address, id, input, today);
  track("earnings_goal_updated", address, { currency: goal.currency });
  return json({ goal: publicGoal(goal) });
});

export const DELETE = handle(async (_req: NextRequest, ctx: RouteContext<"/api/goals/[id]">) => {
  const { id } = await ctx.params;
  const address = await requireSessionAddress();
  await deleteGoal(address, id);
  track("earnings_goal_deleted", address);
  return json({ ok: true });
});
