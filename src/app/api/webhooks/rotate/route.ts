import { handle, json } from "@/lib/api";
import { track } from "@/lib/analytics";
import { requireSessionAddress } from "@/lib/auth";
import { ROTATION_OVERLAP_HOURS } from "@/lib/webhook-policy";
import { endpointView, recentEvents, rotateSecret } from "@/lib/webhooks";

// A new webhook secret, shown once. The old one keeps working for 24 hours.
export const POST = handle(async () => {
  const address = await requireSessionAddress();
  const { endpoint, secret } = await rotateSecret(address);
  track("webhook_secret_rotated", address);
  return json({ endpoint: endpointView(endpoint, await recentEvents(address)), secret, overlapHours: ROTATION_OVERLAP_HOURS });
});
