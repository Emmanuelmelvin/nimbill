"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Alert, OpenInNimiqPay } from "@/components/ui";
import { inNimiqPay } from "@/lib/client/nimiq";
import { FEEDBACK, FEEDBACK_OPTIONS } from "./FeedbackButton";

const noChange = () => () => {};

/**
 * The feedback board on a page of its own (/feedback, and feedback.nimbill.mblob.me). The same board as the chat
 * button, from the same server: anyone can read it, and inside Nimiq Pay people post and vote with their wallet.
 * Marked data-feedback-board, which hides the chat button on this page (see globals.css).
 */
export function FeedbackBoard() {
  const host = useRef<HTMLDivElement>(null);
  // Nimiq Pay is only known in the browser; the server render assumes it, so the hint never flashes inside Pay.
  const outsidePay = useSyncExternalStore(
    noChange,
    () => !inNimiqPay(),
    () => false,
  );
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = host.current;
    const where = FEEDBACK;
    if (!el || !where) return;
    let board: HTMLElement | null = null;
    let gone = false;
    // The widget is a custom element and needs the browser, so it is loaded and made here.
    import("pleasenobugs")
      .then(() => {
        if (gone) return;
        const b = document.createElement("please-no-bugs");
        b.setAttribute("project", where.project);
        b.setAttribute("server", where.server);
        b.setAttribute("mode", "inline");
        b.setAttribute("start", "board");
        b.setAttribute("theme", FEEDBACK_OPTIONS.theme);
        b.setAttribute("app-name", FEEDBACK_OPTIONS.appName);
        b.setAttribute("screenshots", FEEDBACK_OPTIONS.screenshots);
        b.noise = [...FEEDBACK_OPTIONS.noise];
        b.context = { opened: inNimiqPay() ? "Nimiq Pay" : "browser", page: "feedback board" };
        el.replaceChildren(b);
        board = b;
      })
      .catch((e) => {
        console.error("[feedback]", e);
        setFailed(true);
      });
    return () => {
      gone = true;
      board?.remove();
    };
  }, []);

  if (!FEEDBACK) return <Alert kind="info">The feedback board isn&apos;t set up yet.</Alert>;
  return (
    <div className="space-y-4">
      {outsidePay && <OpenInNimiqPay text="Open this page in Nimiq Pay to post and vote. Anyone can read it here." />}
      {failed && <Alert kind="error">Couldn&apos;t load the feedback board. Check your connection and reload the page.</Alert>}
      <div ref={host} data-feedback-board className="min-h-[60vh] border border-line" />
    </div>
  );
}
