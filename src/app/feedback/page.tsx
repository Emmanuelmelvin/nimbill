import type { Metadata } from "next";
import { FeedbackBoard, FeedbackPayBar, FeedbackPayQr } from "@/components/FeedbackBoard";
import { Eyebrow, LogoMark, buttonStyles } from "@/components/ui";
import { pageMetadata, siteUrl } from "@/lib/site";

const description =
  "Report a bug, share an idea or review NimBill, and vote for what you want most. Everyone can read the board; post and vote in Nimiq Pay.";

// Shared as feedback.nimbill.mblob.me, so that is the page's canonical address. The share image stays on the main
// domain (metadataBase), which serves it for both.
const PUBLIC_URL = "https://feedback.nimbill.mblob.me/";
const base = pageMetadata({ title: "Feedback", ogTitle: "Help shape NimBill", description, path: PUBLIC_URL });

export const metadata: Metadata = {
  ...base,
  openGraph: { ...base.openGraph, siteName: "NimBill Feedback" },
  twitter: { ...base.twitter, title: "Help shape NimBill · NimBill feedback" },
};

const KINDS = [
  { dot: "bg-[#e5484d]", title: "Report a bug", text: "Something broken or confusing? Tell us where, and add a screenshot only we see." },
  {
    dot: "bg-[#8b5cf6]",
    title: "Share an idea",
    text: "What would make NimBill better for you? Others vote, so the most wanted rise to the top.",
  },
  { dot: "bg-[#e9a00b]", title: "Write a review", text: "One to five stars and a few words on what works for you." },
];

/**
 * The public feedback board. Also served at the root of feedback.nimbill.mblob.me (the rewrite in next.config.ts),
 * so links back to the app are absolute.
 *
 * The page is exactly one screen high and does not scroll: the board fills what is left and scrolls its posts
 * inside itself (it needs a definite height for that). Wide screens get an intro column beside it.
 */
export default function FeedbackPage() {
  const app = siteUrl().href;
  return (
    // .bleed opens the root layout's narrow column; -mb-12 cancels its bottom padding, so nothing scrolls.
    <div className="bleed -mb-12 flex h-[calc(100dvh-env(safe-area-inset-top,0px))] flex-col">
      <header className="no-print shrink-0 border-b border-line">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-2 px-4 sm:px-6">
          <a href={app} className="flex items-center gap-2 text-ink" aria-label="NimBill">
            <LogoMark />
            <span className="text-lg font-bold tracking-tighter">NimBill</span>
            <span className="ml-1 hidden font-mono text-[11px] font-medium tracking-wider text-muted uppercase sm:inline">Feedback</span>
          </a>
          <a href={app} className={buttonStyles({ size: "sm", variant: "secondary" })}>
            Open NimBill
          </a>
        </div>
      </header>

      <main className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col gap-3 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] sm:px-6 lg:grid lg:grid-cols-[20rem_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:gap-10 lg:py-8">
        <aside className="hidden min-h-0 overflow-y-auto lg:block">
          <Eyebrow>Feedback</Eyebrow>
          <h1 className="mt-2 text-3xl leading-tight font-bold tracking-tight">Help shape NimBill</h1>
          <p className="mt-3 text-muted">
            Everything people have told us, in the open. Vote for what you want most, and see what we&apos;re working on and what&apos;s
            fixed.
          </p>
          <ul className="mt-6 space-y-3">
            {KINDS.map((k) => (
              <li key={k.title} className="flex gap-3">
                <span aria-hidden className={`mt-1.5 h-2.5 w-2.5 shrink-0 ${k.dot}`} />
                <div>
                  <p className="font-semibold">{k.title}</p>
                  <p className="text-sm text-muted">{k.text}</p>
                </div>
              </li>
            ))}
          </ul>
          <FeedbackPayQr className="mt-6" />
        </aside>

        {/* Phones: the heading is for screen readers; the board's own bar says "Feedback". */}
        <h1 className="sr-only lg:hidden">NimBill feedback</h1>
        <FeedbackPayBar className="shrink-0 lg:hidden" />
        <FeedbackBoard className="min-h-0 flex-1 border border-line lg:h-full" />
      </main>
    </div>
  );
}
