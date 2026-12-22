"use client";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { CoinIcon } from "@/components/CoinIcon";
import { cx, withCoins } from "@/components/ui";
import { api } from "@/lib/client/api";
import { useInView } from "@/lib/client/motion";

// Shared pieces of the landing page's layout: the very large two-line headings, the square icon
// tiles that float around the product pictures, and the live numbers from /api/stats.

/** Inline style that sets the animation / transition delay used by the classes in globals.css. */
export const delay = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

/** Fades and lifts its content in when it scrolls into view. */
export function Reveal({ children, delayMs = 0, className }: { children: ReactNode; delayMs?: number; className?: string }) {
  const [ref, inView] = useInView<HTMLDivElement>(0.15);
  return (
    <div ref={ref} data-in={inView || undefined} style={delay(delayMs)} className={cx("reveal", className)}>
      {children}
    </div>
  );
}

/**
 * A two-line headline at poster size, the second line pushed right so the pair reads as a step.
 * `size` "2xl" is for a section that is mostly its heading; "xl" sits above a picture or a form.
 */
export function StepHeading({
  first,
  second,
  size = "2xl",
  as: Tag = "h2",
  className,
}: {
  first: ReactNode;
  second: ReactNode;
  size?: "xl" | "2xl";
  as?: "h1" | "h2";
  className?: string;
}) {
  return (
    <Reveal>
      <Tag className={cx(size === "2xl" ? "text-display-2xl" : "text-display-xl", className)}>
        <span className="block">{withCoins(first)}</span>
        <span className="block pl-[0.5em] sm:pl-[1.2em]">{withCoins(second)}</span>
      </Tag>
    </Reveal>
  );
}

/** What a tile shows: a coin's logo, or a currency's symbol. */
export type TileFace = { coin: "NIM" | "USDT" } | { glyph: string };

/**
 * A square, slightly turned tile with a coin logo or a currency symbol on it, for dark sections.
 * Decorative: the text around it says the same thing in words.
 */
export function Tile({
  face,
  size = "md",
  turn = 0,
  floatDelay,
  className,
}: {
  face: TileFace;
  size?: "sm" | "md" | "lg";
  turn?: number;
  /** Bob up and down, starting this many ms in. Leave out to stay still. */
  floatDelay?: number;
  className?: string;
}) {
  const box = { sm: "h-14 w-14 rounded-xl", md: "h-20 w-20 rounded-2xl", lg: "h-28 w-28 rounded-3xl" }[size];
  const inner = { sm: "h-6 w-6", md: "h-9 w-9", lg: "h-12 w-12" }[size];
  const text = { sm: "text-title", md: "text-headline", lg: "text-display-md" }[size];
  return (
    <span
      aria-hidden
      className={cx("block", floatDelay !== undefined && "lp-float", className)}
      style={floatDelay !== undefined ? delay(floatDelay) : undefined}
    >
      <span
        className={cx("flex items-center justify-center border border-paper/15 bg-ink-soft text-paper", box)}
        style={{ transform: `rotate(${turn}deg)` }}
      >
        {"coin" in face ? (
          <CoinIcon coin={face.coin} className={inner} />
        ) : (
          // A symbol of several letters (KSh) steps down a size so it still fits.
          <span className={cx("leading-none tabular-nums", face.glyph.length > 1 ? "text-title" : text)}>{face.glyph}</span>
        )}
      </span>
    </span>
  );
}

type StatsResponse = { invoicesCreated: number; groups: { count: number }[] };
export type LiveNumbers = { paid: number; created: number };

// One request for the whole page: the nav, the hero and the numbers section all read it.
let pending: Promise<LiveNumbers | null> | null = null;
function loadStats() {
  pending ??= api<StatsResponse>("/api/stats")
    .then((s) => ({ paid: s.groups.reduce((n, g) => n + g.count, 0), created: s.invoicesCreated }))
    .catch(() => {
      pending = null; // try again on the next mount
      return null;
    });
  return pending;
}

/** Payments verified and invoices created so far, or null until they load (or if they can't). */
export function useLiveNumbers(): LiveNumbers | null {
  const [numbers, setNumbers] = useState<LiveNumbers | null>(null);
  useEffect(() => {
    let alive = true;
    loadStats().then((n) => alive && setNumbers(n));
    return () => {
      alive = false;
    };
  }, []);
  return numbers;
}
