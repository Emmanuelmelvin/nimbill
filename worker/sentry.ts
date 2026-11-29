// Starts Sentry for the worker. The web app starts it in src/instrumentation.ts, which Next.js
// loads, but the worker is a plain Node process, so it does it here. Imported first in index.ts so
// Sentry is running before the app code loads. Same settings and scrubbing as the web app; off
// without NEXT_PUBLIC_SENTRY_DSN.
import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "../src/lib/sentry-options";

Sentry.init({
  ...sentryOptions,
  // Tells worker events apart from the web app's in the same Sentry project.
  initialScope: { tags: { process: "worker" } },
  // Each job run is a transaction (worker/observe.ts). `deliver` runs every 2 seconds, so it's
  // traced 10 times less often than the rest (1% in production) to keep the trace volume sane.
  tracesSampler: ({ name, inheritOrSampleWith }) =>
    inheritOrSampleWith(name === "worker.deliver" ? sentryOptions.tracesSampleRate / 10 : sentryOptions.tracesSampleRate),
});
