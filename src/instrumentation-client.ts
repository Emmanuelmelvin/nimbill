// Browser startup hook. Sentry catches uncaught errors and unhandled promise rejections in the
// browser automatically once initialised; page crashes also go through app/error.tsx.
import * as Sentry from "@sentry/nextjs";
import { posthog } from "posthog-js";
import { REPLAY_MASKING, isPayerPage, replayGuard } from "@/lib/client/replay";
import { sentryOptions } from "@/lib/sentry-options";

const posthogKey = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const posthogHost = process.env.NEXT_PUBLIC_POSTHOG_HOST;

const posthogOn = !!(posthogKey && posthogHost);

if (posthogOn) {
  posthog.init(posthogKey!, {
    api_host: posthogHost,
    defaults: "2025-05-24",
    capture_exceptions: true,
    tracing_headers: [window.location.hostname],
    debug: process.env.NODE_ENV === "development",
    // Its random visitor id lives in local storage, so NimBill sets no cookie besides sign-in.
    persistence: "localStorage",
    // Clicks are recorded without the clicked element's text: it can be a client's name or an amount.
    mask_all_text: true,
    mask_all_element_attributes: true,
    // Session replay (when on in the PostHog project): masked everywhere, never on payer pages.
    // See lib/client/replay.ts.
    session_recording: REPLAY_MASKING,
    disable_session_recording: isPayerPage(window.location.pathname),
  });
} else if (process.env.NODE_ENV === "development") {
  // Analytics are optional: warn rather than break the app for anyone without PostHog set up.
  const missingVariable = posthogKey ? "NEXT_PUBLIC_POSTHOG_HOST" : "NEXT_PUBLIC_POSTHOG_KEY";
  console.warn(`[nimbill] ${missingVariable} is not set, so PostHog analytics are off.`);
}

Sentry.init({ ...sentryOptions });

const syncReplay = replayGuard(
  window.location.pathname,
  () => posthog.stopSessionRecording(),
  () => posthog.startSessionRecording(),
);

export function onRouterTransitionStart(href: string, navigationType: string) {
  Sentry.captureRouterTransitionStart(href, navigationType);
  if (posthogOn) syncReplay(new URL(href, window.location.href).pathname);
}
