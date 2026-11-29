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
});
