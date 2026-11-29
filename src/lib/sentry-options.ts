// Shared Sentry settings for the browser, Node.js and Edge runtimes.
// Sentry is off unless NEXT_PUBLIC_SENTRY_DSN is set. Invoices contain client names and emails and
// requests carry session cookies, so collection is locked down and anything that slips through is
// scrubbed before sending.
import type { ErrorEvent, Log } from "@sentry/nextjs";

const EMAIL = /[^\s@"'<>]+@[^\s@"'<>]+\.[a-z]{2,}/gi;
const scrubText = (s: string) => s.replace(EMAIL, "[email]");

/** Strings anywhere in extra context (reportError, reportProblem) get the same treatment. */
function scrubValue(value: unknown, depth = 0): unknown {
  if (typeof value === "string") return scrubText(value);
  if (!value || typeof value !== "object" || depth > 4) return value;
  if (Array.isArray(value)) return value.map((v) => scrubValue(v, depth + 1));
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, scrubValue(v, depth + 1)]));
}

function scrubEvent(event: ErrorEvent): ErrorEvent {
  delete event.user;
  if (event.request) {
    delete event.request.cookies;
    delete event.request.data;
    delete event.request.query_string;
    if (event.request.headers) event.request.headers = { "user-agent": event.request.headers["user-agent"] ?? "" };
  }
  if (event.message) event.message = scrubText(event.message);
  for (const ex of event.exception?.values ?? []) if (ex.value) ex.value = scrubText(ex.value);
  if (event.extra) event.extra = scrubValue(event.extra) as typeof event.extra;
  return event;
}

function scrubLog(log: Log): Log {
  if (typeof log.message === "string") log.message = scrubText(log.message);
  return log;
}

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
const isProd = process.env.NODE_ENV === "production";

export const sentryOptions = {
  dsn,
  enabled: !!dsn,
  // Without a NODE_ENV (e.g. the worker started with plain node), Sentry would label events "production".
  environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT || process.env.NODE_ENV || "development",
  // Performance tracing: every request in development, 10% in production.
  tracesSampleRate: isProd ? 0.1 : 1,
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: { request: { allow: ["user-agent", "content-type", "accept"] }, response: false },
    httpBodies: [] as never[],
    urlQueryParams: false,
    databaseQueryData: false,
    stackFrameVariables: false,
  },
  beforeSend: scrubEvent,
  beforeSendLog: scrubLog,
};
