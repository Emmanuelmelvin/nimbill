import { handle, json } from "@/lib/api";
import { track } from "@/lib/analytics";
import { requireSessionAddress } from "@/lib/auth";
import { ensureMerchant } from "@/lib/invoices";
import { createGoal, listGoals, publicGoal } from "@/lib/ledger";
import { GoalBody } from "@/lib/schemas";

export const GET = handle(async () => {
  const address = await requireSessionAddress();
  return json({ goals: (await listGoals(address)).map(publicGoal) });
});

export const POST = handle(async (req: Request) => {
  const address = await requireSessionAddress();
  const { today, ...input } = GoalBody.parse(await req.json());
  await ensureMerchant(address);
  const goal = await createGoal(address, input, today);
  track("earnings_goal_created", address, { currency: goal.currency });
  return json({ goal: publicGoal(goal) }, 201);
});
