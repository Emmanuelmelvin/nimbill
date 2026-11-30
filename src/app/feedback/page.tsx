import { FeedbackBoard } from "@/components/FeedbackBoard";
import { LogoMark, TextLink } from "@/components/ui";
import { pageMetadata, siteUrl } from "@/lib/site";

const description = "Bugs, ideas and reviews from people using NimBill, and what we did about them.";

export const metadata = pageMetadata({ title: "Feedback", ogTitle: "NimBill feedback", description, path: "/feedback" });

/**
 * The public feedback board. Also served at the root of feedback.nimbill.mblob.me (the rewrite in next.config.ts),
 * so links back to the app are absolute.
 */
export default function FeedbackPage() {
  const app = siteUrl().href;
  return (
    <>
      <header className="no-print mb-6 flex h-16 items-center justify-between gap-2 border-b border-line">
        <a href={app} className="flex items-center gap-2 text-ink" aria-label="NimBill">
          <LogoMark />
          <span className="text-lg font-bold tracking-tighter">NimBill</span>
        </a>
        <TextLink href={app}>Open NimBill</TextLink>
      </header>
      {/* The board has its own "Feedback" title bar, so the page adds only the visually hidden heading. */}
      <h1 className="sr-only">NimBill feedback</h1>
      <FeedbackBoard />
    </>
  );
}
