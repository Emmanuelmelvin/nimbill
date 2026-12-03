import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { isIP } from "node:net";
import { and, desc, eq } from "drizzle-orm";
import { getDb, schema } from "./db";
import type { Invoice, PaymentIssue, WebhookEndpoint, WebhookEvent, WebhookEventType } from "./db/schema";
import { env, isProd } from "./env";
import { Errors } from "./errors";
import { logger } from "./logger";
import { reportProblem } from "./observability";
import { track } from "./analytics";
import { ROTATION_OVERLAP_HOURS, STORE_EVENT_TYPES, removalDate, type StoreEventType } from "./webhook-policy";
import { checkSignature } from "./webhook-signature";

// "Pay with NimBill": a merchant's store creates board invoices with signed requests and gets a
// webhook when one is paid. No API key: the one webhook secret signs both ways (see
// webhook-signature.ts). Delivery is done by the webhook worker, which reads webhook_events.

/** How long the old secret keeps working after a rotation. */
const ROTATION_OVERLAP_MS = ROTATION_OVERLAP_HOURS * 3600 * 1000;

const ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";
function randomId(prefix: string, len: number): string {
  const limit = 256 - (256 % ALPHABET.length);
  let out = "";
  while (out.length < len) {
    for (const b of randomBytes(len)) if (b < limit && out.length < len) out += ALPHABET[b % ALPHABET.length];
  }
  return `${prefix}_${out}`;
}

// ---------- secrets at rest ----------

const DEV_KEY = "nimbill-dev-only-webhook-key-never-use-in-production";

function key(): Buffer {
  const secret = env.WEBHOOK_KEY_SECRET ?? (isProd ? null : DEV_KEY);
  if (!secret) throw Errors.config("WEBHOOK_KEY_SECRET (32+ chars) must be set in production to use webhooks.");
  return createHash("sha256").update(`nimbill-webhook-secret-v1:${secret}`).digest();
}

/** A new webhook secret, shown to the merchant once. */
export const newWebhookSecret = () => `whsec_${randomBytes(32).toString("base64url")}`;

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv, ct, c.getAuthTag()].map((p) => (typeof p === "string" ? p : p.toString("base64url"))).join(".");
}

export function decryptSecret(enc: string): string {
  const [v, iv, ct, tag] = enc.split(".");
  if (v !== "v1" || !iv || !ct || !tag) throw Errors.internal("Unreadable webhook secret.");
  const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(ct, "base64url")), d.final()]).toString("utf8");
}

/** Every secret that may sign right now: the current one, then the rotated-out one while it lasts. */
export function activeSecrets(ep: WebhookEndpoint, now = Date.now()): string[] {
  const out = [decryptSecret(ep.secretEnc)];
  if (ep.previousSecretEnc && ep.previousExpiresAt && ep.previousExpiresAt.getTime() > now) out.push(decryptSecret(ep.previousSecretEnc));
  return out;
}

// ---------- URLs ----------

const LOCAL_NAME = /(^|\.)(localhost|local|internal|lan|home|arpa)$/i;

/** Hosts that are obviously not a public website. The worker checks the resolved IP again on every delivery. */
function privateHost(hostname: string): boolean {
  const h = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (LOCAL_NAME.test(h)) return true;
  const v = isIP(h);
  if (v === 4) {
    const [a, b] = h.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b < 128) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b < 32) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }
  if (v === 6) return h === "::" || h === "::1" || /^(fc|fd|fe8|fe9|fea|feb)/.test(h) || h.startsWith("::ffff:");
  return false;
}

/** A URL NimBill may send people or webhooks to: https on a public host (plain http on localhost in development). */
export function checkPublicUrl(raw: string, what: string): URL {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    throw Errors.validation(`${what} must be a full URL, like https://shop.example.com/…`);
  }
  if (u.username || u.password) throw Errors.validation(`${what} can't contain a username or password.`);
  const devLocal = !isProd && u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  if (devLocal) return u;
  if (u.protocol !== "https:") throw Errors.validation(`${what} must start with https://`);
  if (privateHost(u.hostname)) throw Errors.validation(`${what} must be on a public website, not a local or private address.`);
  return u;
}

/** The returnUrl a signed invoice asked for, if it is on the store's allowed origin. */
export function checkReturnUrl(ep: WebhookEndpoint, raw: string): string {
  if (!ep.returnOrigin) throw Errors.validation("Set the store's address in NimBill Settings → Webhooks before sending returnUrl.");
  const u = checkPublicUrl(raw, "returnUrl");
  if (u.origin !== ep.returnOrigin) throw Errors.validation(`returnUrl must be on ${ep.returnOrigin}, the store address saved in NimBill.`);
  return u.toString();
}

// ---------- endpoints (Settings → Webhooks) ----------

export async function getEndpoint(merchantAddress: string): Promise<WebhookEndpoint | null> {
  const db = await getDb();
  const [ep] = await db.select().from(schema.webhookEndpoints).where(eq(schema.webhookEndpoints.merchantAddress, merchantAddress));
  return ep ?? null;
}

export type EndpointInput = { url: string; returnOrigin?: string | null; enabled?: boolean; events?: StoreEventType[] };

/** The chosen events, in the usual order, without repeats. At least one is required. */
function cleanEvents(events: StoreEventType[] | undefined): StoreEventType[] | undefined {
  if (events === undefined) return undefined;
  const chosen = STORE_EVENT_TYPES.filter((t) => events.includes(t));
  if (!chosen.length) throw Errors.badRequest("Pick at least one event to receive, or turn webhooks off.");
  return chosen;
}

/** Whether the merchant's endpoint wants this event type. webhook.test always goes. */
export const wantsEvent = (ep: WebhookEndpoint, type: WebhookEventType) => type === "webhook.test" || ep.events.includes(type);

/** Create the merchant's endpoint (the answer carries its new secret, once) or change its settings. */
export async function saveEndpoint(merchantAddress: string, input: EndpointInput): Promise<{ endpoint: WebhookEndpoint; secret?: string }> {
  const url = checkPublicUrl(input.url, "The webhook URL").toString();
  const returnOrigin =
    input.returnOrigin === undefined
      ? undefined
      : input.returnOrigin
        ? checkPublicUrl(input.returnOrigin, "The store address").origin
        : null;
  const events = cleanEvents(input.events);
  const db = await getDb();
  const existing = await getEndpoint(merchantAddress);
  if (existing) {
    // A new URL, or turning webhooks back on (also after NimBill removed them), starts the health
    // record over: the failures were about the old setup (see lib/webhook-health.ts).
    const turningOn = input.enabled === true && !existing.enabled;
    const fresh = url !== existing.url || turningOn;
    const [endpoint] = await db
      .update(schema.webhookEndpoints)
      .set({
        url,
        ...(returnOrigin !== undefined ? { returnOrigin } : {}),
        ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
        ...(events ? { events } : {}),
        ...(fresh ? { failingSince: null, consecutiveFailures: 0, warnedAt: null } : {}),
        ...(turningOn ? { disabledReason: null, disabledAt: null } : {}),
        updatedAt: new Date(),
      })
      .where(eq(schema.webhookEndpoints.id, existing.id))
      .returning();
    return { endpoint };
  }
  const secret = newWebhookSecret();
  const [endpoint] = await db
    .insert(schema.webhookEndpoints)
    .values({
      id: randomId("we", 12),
      merchantAddress,
      url,
      returnOrigin: returnOrigin ?? null,
      secretEnc: encryptSecret(secret),
      enabled: input.enabled ?? true,
      events: events ?? STORE_EVENT_TYPES,
    })
    .onConflictDoNothing()
    .returning();
  if (!endpoint) throw Errors.conflict("Webhooks were just set up in another tab. Reload the page.");
  return { endpoint, secret };
}

/** A new secret. The old one keeps working for ROTATION_OVERLAP_MS, so the store can switch without downtime. */
export async function rotateSecret(merchantAddress: string): Promise<{ endpoint: WebhookEndpoint; secret: string }> {
  const ep = await getEndpoint(merchantAddress);
  if (!ep) throw Errors.notFound("Set up webhooks first.");
  const secret = newWebhookSecret();
  const db = await getDb();
  const [endpoint] = await db
    .update(schema.webhookEndpoints)
    .set({
      secretEnc: encryptSecret(secret),
      previousSecretEnc: ep.secretEnc,
      previousExpiresAt: new Date(Date.now() + ROTATION_OVERLAP_MS),
      updatedAt: new Date(),
    })
    .where(eq(schema.webhookEndpoints.id, ep.id))
    .returning();
  return { endpoint, secret };
}

/** Turn webhooks off for good. Signed requests with the old secret stop working at once. */
export async function deleteEndpoint(merchantAddress: string): Promise<void> {
  const db = await getDb();
  await db.delete(schema.webhookEndpoints).where(eq(schema.webhookEndpoints.merchantAddress, merchantAddress));
}

export async function recentEvents(merchantAddress: string, limit = 20): Promise<WebhookEvent[]> {
  const db = await getDb();
  return db
    .select()
    .from(schema.webhookEvents)
    .where(eq(schema.webhookEvents.merchantAddress, merchantAddress))
    .orderBy(desc(schema.webhookEvents.createdAt))
    .limit(limit);
}

/** One of the merchant's own events, or null (also for someone else's). */
export async function getEvent(merchantAddress: string, id: string): Promise<WebhookEvent | null> {
  const db = await getDb();
  const [ev] = await db
    .select()
    .from(schema.webhookEvents)
    .where(and(eq(schema.webhookEvents.id, id), eq(schema.webhookEvents.merchantAddress, merchantAddress)));
  return ev ?? null;
}

/**
 * How the endpoint is doing, for Settings and the dashboard (lib/webhook-health.ts does the work):
 *   ok       nothing to say
 *   failing  recent deliveries failed, no warning yet (Settings only)
 *   warned   failing for a day: will be removed on `removeAt` unless a delivery gets through
 *   removed  NimBill turned webhooks off after days of failures; saving turns them back on
 */
export function endpointHealth(ep: WebhookEndpoint, now = new Date()) {
  const iso = (d: Date | null) => d?.toISOString() ?? null;
  const state: "ok" | "failing" | "warned" | "removed" =
    !ep.enabled && ep.disabledReason === "failing"
      ? "removed"
      : ep.enabled && ep.warnedAt
        ? "warned"
        : ep.enabled && ep.failingSince && ep.consecutiveFailures > 0
          ? "failing"
          : "ok";
  return {
    state,
    failingSince: iso(ep.failingSince),
    consecutiveFailures: ep.consecutiveFailures,
    removeAt: state === "warned" && ep.failingSince ? removalDate(ep.failingSince, ep.warnedAt, now).toISOString() : null,
    removedAt: state === "removed" ? iso(ep.disabledAt) : null,
  };
}
export type EndpointHealth = ReturnType<typeof endpointHealth>;

/** For the dashboard: only the news a merchant must act on (a warning or a removal), else null. */
export async function webhookAlert(merchantAddress: string): Promise<EndpointHealth | null> {
  const ep = await getEndpoint(merchantAddress);
  if (!ep) return null;
  const h = endpointHealth(ep);
  return h.state === "warned" || h.state === "removed" ? h : null;
}

/** What the merchant sees in Settings. Never the secret. */
export function endpointView(ep: WebhookEndpoint, events: WebhookEvent[]) {
  const rotating = ep.previousExpiresAt && ep.previousExpiresAt.getTime() > Date.now() ? ep.previousExpiresAt.toISOString() : null;
  return {
    id: ep.id,
    url: ep.url,
    returnOrigin: ep.returnOrigin,
    enabled: ep.enabled,
    /** The event types this endpoint receives. */
    subscribed: ep.events,
    createdAt: ep.createdAt.toISOString(),
    /** Until when the previous secret still works, while a rotation is in progress. */
    previousSecretValidUntil: rotating,
    health: endpointHealth(ep),
    events: events.map((e) => ({
      id: e.id,
      type: e.type,
      invoiceId: e.invoiceId,
      status: e.status,
      attempts: e.attempts,
      lastStatus: e.lastStatus,
      lastError: e.lastError,
      createdAt: e.createdAt.toISOString(),
      deliveredAt: e.deliveredAt?.toISOString() ?? null,
      /** When the worker tries again; only while it's still pending. */
      nextAttemptAt: e.status === "pending" ? e.nextAttemptAt.toISOString() : null,
    })),
  };
}
export type WebhookEndpointView = ReturnType<typeof endpointView>;

// ---------- signed store requests ----------

/**
 * A board invoice request carried a NimBill-Signature header: check it against the board owner's
 * secret. A present but wrong signature is an error, never silently treated as anonymous, so a
 * store with a bad secret finds out at once instead of missing every webhook.
 */
export async function verifyStoreRequest(merchantAddress: string, header: string, rawBody: string): Promise<WebhookEndpoint> {
  const ep = await getEndpoint(merchantAddress);
  if (!ep || !ep.enabled) throw Errors.unauthorized("This merchant has no webhooks turned on, so signed requests can't be accepted.");
  const r = checkSignature(header, rawBody, activeSecrets(ep));
  if (r.ok) return ep;
  throw Errors.unauthorized(
    r.reason === "expired"
      ? "The NimBill-Signature timestamp is more than 5 minutes off. Sign each request when you send it, and check the server clock."
      : r.reason === "malformed"
        ? 'The NimBill-Signature header must look like "t=<unix seconds>,v1=<hex HMAC-SHA256>".'
        : "The NimBill-Signature doesn't match. Sign the exact raw body with your webhook secret.",
  );
}

// ---------- outbox ----------

/** "Send test event": queue a webhook.test with a made-up paid invoice, so the store can check its handler. */
export async function queueTestEvent(merchantAddress: string): Promise<void> {
  const ep = await getEndpoint(merchantAddress);
  if (!ep) throw Errors.notFound("Set up webhooks first.");
  if (!ep.enabled) throw Errors.badRequest("Turn webhooks on to send a test event.");
  const db = await getDb();
  await db.insert(schema.webhookEvents).values({
    id: randomId("evt", 16),
    merchantAddress,
    type: "webhook.test",
    invoiceId: randomId("test", 10),
  });
}

/**
 * Queue the "invoice.paid" webhook. Called from markPaid right after the unpaid -> paid update, for
 * signed invoices only. Idempotent (unique type + invoice), and it never throws: payment confirmation
 * must not fail because of a webhook. A row missed here is added again by the worker's sweep.
 */
export async function recordInvoicePaid(inv: Invoice): Promise<void> {
  await recordEvent(inv, "invoice.paid");
}

/**
 * Queue "invoice.expired". Called by the worker right after the unpaid -> expired update (lib/webhook-watch.ts).
 * Same guarantees as recordInvoicePaid; a row missed here is added again by the sweep.
 */
export async function recordInvoiceExpired(inv: Invoice): Promise<void> {
  await recordEvent(inv, "invoice.expired");
}

/**
 * Queue "invoice.payment_issue": NIM carrying this invoice's memo reached the merchant but didn't pay
 * the invoice. One event per transaction, however often it is seen. Never throws.
 */
export async function recordPaymentIssue(inv: Invoice, issue: PaymentIssue): Promise<void> {
  await recordEvent(inv, "invoice.payment_issue", issue);
}

/**
 * Queue "invoice.gift_card_used": a gift card or prepaid balance went on a store invoice. Once per
 * card (`useId`, its gift_card_uses row): several cards on one invoice send one each. When the cards
 * cover the whole invoice, invoice.paid follows as usual. Never throws.
 */
export async function recordGiftCardUsed(inv: Invoice, useId: string): Promise<void> {
  await recordEvent(inv, "invoice.gift_card_used", undefined, useId);
}

async function recordEvent(inv: Invoice, type: StoreEventType, issue?: PaymentIssue, giftCardUseId?: string): Promise<void> {
  if (!inv.integrationId || inv.isDemo) return;
  try {
    // Only what the store chose (Settings → Webhooks). No endpoint: queued anyway, and delivery
    // gives up with a reason the merchant can see if they set webhooks up again.
    const ep = await getEndpoint(inv.merchantAddress);
    if (ep && !wantsEvent(ep, type)) return;
    const db = await getDb();
    const inserted = await db
      .insert(schema.webhookEvents)
      .values({
        id: randomId("evt", 16),
        merchantAddress: inv.merchantAddress,
        type,
        invoiceId: inv.id,
        txHash: issue?.txHash ?? null,
        issue: issue ?? null,
        giftCardUseId: giftCardUseId ?? null,
      })
      .onConflictDoNothing()
      .returning({ id: schema.webhookEvents.id });
    if (issue && inserted.length) {
      logger.info("payment issue found", { invoiceId: inv.id, reason: issue.reason, txHash: issue.txHash });
      track("payment_issue_found", inv.merchantAddress, { reason: issue.reason, currency: inv.currency });
    }
  } catch (e) {
    reportProblem("webhook_event_not_recorded", "webhook event not recorded", { invoiceId: inv.id, type }, { error: e });
  }
}
