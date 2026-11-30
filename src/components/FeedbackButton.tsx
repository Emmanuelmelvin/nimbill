"use client";
import { useState } from "react";
import { cx } from "@/components/ui";
import { inNimiqPay } from "@/lib/client/nimiq";
import { toast } from "@/lib/client/toast";

// NimBill's feedback board: a PleaseNoBugs server on Fly (feedback/fly.toml). Both are public values.
const project = process.env.NEXT_PUBLIC_FEEDBACK_PROJECT;
const server = process.env.NEXT_PUBLIC_FEEDBACK_SERVER;

/** Where the board lives, or null until both values are set. */
export const FEEDBACK = project && server ? { project, server } : null;

/** How the board looks and behaves, the same from the chat button and on the /feedback page. */
export const FEEDBACK_OPTIONS = {
  appName: "NimBill",
  theme: "light",
  // Screens show amounts, client names and addresses, so screenshots stay with us (the server enforces it too).
  screenshots: "owners",
  noise: ["nimbill", "nim", "invoice", "wallet"],
} as const;

/**
 * A chat button in the bottom-right corner of every page that opens the feedback board over the app: bugs,
 * ideas and reviews. Inside Nimiq Pay the board signs in with the user's wallet by itself; elsewhere people
 * can read it. Sits above the phone tab bar where there is one (see .feedback-fab in globals.css), and shows
 * nothing until the board is configured.
 */
export function FeedbackButton() {
  const [busy, setBusy] = useState(false);
  if (!FEEDBACK) return null;
  const board = FEEDBACK;

  async function openBoard() {
    if (busy) return;
    setBusy(true);
    try {
      // Loaded on tap: the widget is a custom element and needs the browser.
      const { open } = await import("pleasenobugs");
      open({
        ...board,
        ...FEEDBACK_OPTIONS,
        noise: [...FEEDBACK_OPTIONS.noise],
        // Shown to owners only, on bug reports.
        context: { opened: inNimiqPay() ? "Nimiq Pay" : "browser", page: location.pathname },
      });
    } catch (e) {
      console.error("[feedback]", e);
      toast.error("Couldn't open the feedback board", { description: "Check your connection and try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={openBoard}
      aria-label="Send feedback"
      title="Send feedback"
      aria-busy={busy || undefined}
      className={cx(
        // A black circle: the one round thing in NimBill, on purpose (globals.css squares everything else off,
        // so the radius is set here as an arbitrary value). The thin white ring keeps it clear of black UI behind it.
        "feedback-fab no-print fixed right-4 z-40 flex h-12 w-12 items-center justify-center rounded-[50%] border border-paper bg-ink text-paper shadow-[0_6px_20px_rgba(0,0,0,0.25)] transition-transform active:scale-95",
        busy && "opacity-70",
      )}
    >
      <svg aria-hidden viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round">
        <path d="M4 5h16v11H9l-5 4z" />
        <path d="M8 9.5h8M8 12.5h5" strokeLinecap="square" />
      </svg>
    </button>
  );
}
