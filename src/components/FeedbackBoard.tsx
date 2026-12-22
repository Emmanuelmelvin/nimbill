"use client";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Alert, AnchorButton, TextLink } from "@/components/ui";
import { inNimiqPay, openInNimiqPayLink } from "@/lib/client/nimiq";
import { FEEDBACK, FEEDBACK_OPTIONS } from "./FeedbackButton";

const noChange = () => () => {};

/**
 * This page's address in Nimiq Pay, where people sign in with their wallet to post and vote. Null inside Nimiq Pay
 * (nothing to open) and during the server render (the address and Pay are only known in the browser).
 */
function usePayLink(): string | null {
  return useSyncExternalStore(
    noChange,
    () => (inNimiqPay() ? null : openInNimiqPayLink(location.origin + location.pathname)),
    () => null,
  );
}

/**
 * The feedback board on a page of its own (/feedback, and feedback.nimbill.mblob.me). The same board as the chat
 * button, from the same server. It fills its parent's height and scrolls its posts inside itself: give the parent
 * a definite height, or the board's list can't scroll and swallows the wheel. Marked data-feedback-board, which
 * hides the chat button on this page (see globals.css).
 */
export function FeedbackBoard({ className }: { className?: string }) {
  const host = useRef<HTMLDivElement>(null);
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
        b.style.display = "block";
        b.style.height = "100%";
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
  if (failed) return <Alert kind="error">Couldn&apos;t load the feedback board. Check your connection and reload the page.</Alert>;
  return <div ref={host} data-feedback-board className={className} />;
}

/** Phones, outside Nimiq Pay: one line above the board that opens it in Pay. */
export function FeedbackPayBar({ className }: { className?: string }) {
  const link = usePayLink();
  if (!link) return null;
  return (
    <div className={className}>
      <div className="flex items-center justify-between gap-3 rounded-xl border border-line px-4 py-2">
        <p className="text-sm">Post and vote in Nimiq Pay.</p>
        <AnchorButton href={link} size="sm" className="shrink-0">
          Open in Nimiq Pay
        </AnchorButton>
      </div>
    </div>
  );
}

/** Wide screens, outside Nimiq Pay: a QR code to carry the board to the phone, where people post and vote. */
export function FeedbackPayQr({ className }: { className?: string }) {
  const link = usePayLink();
  if (!link) return null;
  return (
    <div className={className}>
      <div className="flex gap-4 rounded-2xl border border-line p-4">
        <div className="shrink-0 rounded-xl border border-line bg-paper p-1.5">
          <QRCodeSVG value={link} size={96} level="M" />
        </div>
        <div className="min-w-0">
          <p className="font-semibold">Post from your phone</p>
          <p className="mt-1 text-sm text-muted">Scan to open this board in Nimiq Pay, where you sign in with your wallet.</p>
          <p className="mt-2 text-xs text-muted">
            No Nimiq Pay?{" "}
            <TextLink href="https://nimiq.com/nimiq-pay" external muted>
              Get it
            </TextLink>
          </p>
        </div>
      </div>
    </div>
  );
}
