import "server-only";
import { SeverityNumber } from "@opentelemetry/api-logs";
import { OTLPLogExporter } from "@opentelemetry/exporter-logs-otlp-http";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { BatchLogRecordProcessor, LoggerProvider } from "@opentelemetry/sdk-logs";

const token = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const host = process.env.NEXT_PUBLIC_POSTHOG_HOST;
const configured = Boolean(token && host);

if (!configured && process.env.NODE_ENV !== "production") {
  const missing = token ? "NEXT_PUBLIC_POSTHOG_HOST" : "NEXT_PUBLIC_POSTHOG_KEY";
  console.warn(
    `${missing} variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once ${missing} is configured`,
  );
}

export const posthogLogProvider = new LoggerProvider({
  resource: resourceFromAttributes({ "service.name": "nimbill" }),
  processors: configured
    ? [
        new BatchLogRecordProcessor({
          exporter: new OTLPLogExporter({
            url: `${host!.replace(/\/$/, "")}/i/v1/logs`,
            timeoutMillis: 2_000,
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
          }),
        }),
      ]
    : [],
});

// This logger is intentionally separate from Winston so only log records added by this integration leave the app.
export const posthogLog = posthogLogProvider.getLogger("nimbill.posthog");

export { SeverityNumber };

export async function flushPosthogLogs() {
  await posthogLogProvider.forceFlush().catch(() => {});
}

export async function shutdownPosthogLogs() {
  await new Promise<void>((resolve) => {
    const timeout = setTimeout(resolve, 3_000);
    void posthogLogProvider.shutdown().finally(() => {
      clearTimeout(timeout);
      resolve();
    });
  });
}
