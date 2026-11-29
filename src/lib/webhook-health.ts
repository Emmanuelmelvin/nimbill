import "server-only";
import { and, eq, gt, gte, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import { mail } from "./clients";
import { getDb, schema } from "./db";
import type { WebhookEndpoint } from "./db/schema";
import { removedEmail, warningEmail, type Email } from "./emails";
import { AppError } from "./errors";
import { logger } from "./logger";
import { metrics } from "./observability";
import { track } from "./analytics";
import { FAILING_MIN_ATTEMPTS, FAILING_REMOVE_AFTER_DAYS, FAILING_WARN_AFTER_HOURS, REMOVAL_NOTICE_HOURS } from "./webhook-policy";

// Endpoints that keep failing. Modelled on Stripe and Svix: judged by how long every delivery has
// failed, not only how many attempts, so a busy store isn't removed over one bad hour.
//
//   every attempt     a 2xx resets the endpoint; anything else counts a failure (recordAttempt)
//   failing 24 h      (and 5+ failures in a row) the merchant is warned: email + Settings + dashboard
//   failing 5 days    (and 48 h+ after the warning) webhooks are removed: turned off, email, Settings
//
// "Removed" turns the endpoint off and says why; it keeps the URL and the secret, so the merchant
// turns it back on by saving a working URL (lib/webhooks.ts saveEndpoint resets all of this).
// The checks run in the webhook worker (worker/index.ts), next to delivery.

/** Called by the worker after every delivery attempt that reached (or tried to reach) the store. */
export async function recordAttempt(endpointId: string, ok: boolean): Promise<void> {
  const db = await getDb();
  const t = schema.webhookEndpoints;
  if (ok) {
    // Only write when there is something to reset, so healthy endpoints cost no extra writes.
    await db
      .update(t)
      .set({ failingSince: null, consecutiveFailures: 0, warnedAt: null })
      .where(and(eq(t.id, endpointId), or(isNotNull(t.failingSince), gt(t.consecutiveFailures, 0))));
    return;
  }
  await db
    .update(t)
    .set({ failingSince: sql`coalesce(${t.failingSince}, now())`, consecutiveFailures: sql`${t.consecutiveFailures} + 1` })
    .where(eq(t.id, endpointId));
}

/** Warn the endpoints that just crossed 24 h of failures and remove the ones past 5 days. Returns how many of each. */
export async function checkEndpointHealth(now = new Date()): Promise<{ warned: number; removed: number }> {
  const db = await getDb();
  const t = schema.webhookEndpoints;
  const failing = and(eq(t.enabled, true), isNotNull(t.failingSince), gte(t.consecutiveFailures, FAILING_MIN_ATTEMPTS));

  // Each step claims the row with a conditional UPDATE … RETURNING, so two workers never email twice.
  const warned = await db
    .update(t)
    .set({ warnedAt: now })
    .where(and(failing, isNull(t.warnedAt), lte(t.failingSince, new Date(now.getTime() - FAILING_WARN_AFTER_HOURS * 3_600_000))))
    .returning();
  for (const ep of warned) {
    logger.warn("webhook endpoint failing: merchant warned", { endpointId: ep.id, failures: ep.consecutiveFailures });
    metrics.webhookEndpoint("warned");
    track("webhook_endpoint_warned", ep.merchantAddress, { failures: ep.consecutiveFailures });
    await emailMerchant(ep, "warning", () => warningEmail(ep, now));
  }

  const removed = await db
    .update(t)
    .set({ enabled: false, disabledReason: "failing", disabledAt: now, updatedAt: now })
    .where(
      and(
        failing,
        lte(t.failingSince, new Date(now.getTime() - FAILING_REMOVE_AFTER_DAYS * 86_400_000)),
        lte(t.warnedAt, new Date(now.getTime() - REMOVAL_NOTICE_HOURS * 3_600_000)),
      ),
    )
    .returning();
  for (const ep of removed) {
    logger.warn("webhook endpoint removed after repeated failures", { endpointId: ep.id, failures: ep.consecutiveFailures });
    metrics.webhookEndpoint("removed");
    track("webhook_endpoint_removed", ep.merchantAddress, { by: "health_job", failures: ep.consecutiveFailures });
    await emailMerchant(ep, "removed", () => removedEmail(ep));
  }

  return { warned: warned.length, removed: removed.length };
}

// ---------- email ----------

/** Sends to the email saved in Settings, if any. Never throws: Settings and the dashboard show the same news. */
async function emailMerchant(ep: WebhookEndpoint, kind: "warning" | "removed", build: () => Promise<Email>): Promise<void> {
  if (!mail.configured) return;
  try {
    const db = await getDb();
    const [m] = await db
      .select({ email: schema.merchants.email })
      .from(schema.merchants)
      .where(eq(schema.merchants.address, ep.merchantAddress));
    if (!m?.email) return;
    // One key per failing streak, so a retry or a second worker can never send it twice.
    const streak = (kind === "removed" ? ep.disabledAt : ep.failingSince)?.getTime() ?? 0;
    await mail.send({ to: m.email, ...(await build()), idempotencyKey: `webhook-${kind}/${ep.id}/${streak}` });
    logger.info("webhook health email sent", { kind, endpointId: ep.id });
    metrics.emailSent(kind === "warning" ? "webhook_warning" : "webhook_removed", "sent");
  } catch (e) {
    const err = e as Error;
    metrics.emailSent(kind === "warning" ? "webhook_warning" : "webhook_removed", "failed");
    logger.warn("webhook health email failed", {
      kind,
      endpointId: ep.id,
      error: err.message,
      ...(AppError.is(err) ? { code: err.code, details: err.details } : {}),
    });
  }
}
