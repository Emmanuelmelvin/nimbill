// Browser startup hook. Sentry catches uncaught errors and unhandled promise rejections in the
// browser automatically once initialised; page crashes also go through app/error.tsx.
import * as Sentry from "@sentry/nextjs";
import posthog from "posthog-js";
import { sentryOptions } from "@/lib/sentry-options";

const posthogKey = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const posthogHost = process.env.NEXT_PUBLIC_POSTHOG_HOST;

if (posthogKey && posthogHost) {
  posthog.init(posthogKey, {
    api_host: posthogHost,
    defaults: "2025-05-24",
    capture_exceptions: true,
    tracing_headers: [window.location.hostname],
    debug: process.env.NODE_ENV === "development",
  });
} else if (process.env.NODE_ENV === "development") {
  const missingVariable = posthogKey ? "NEXT_PUBLIC_POSTHOG_HOST" : "NEXT_PUBLIC_POSTHOG_KEY";
  throw new Error(
    `${missingVariable} variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once ${missingVariable} is configured`,
  );
}

Sentry.init({ ...sentryOptions });

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
