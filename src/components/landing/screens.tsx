"use client";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { LogoMark, TABS, TAB_ICON, cx } from "@/components/ui";
import { useReducedMotion } from "@/lib/client/motion";

// Building blocks for the landing page's pictures of the app: a phone, a browser window, the app's
// own bars, and the small moving parts that play inside them (see the lp-* classes in globals.css).
// Everything in here is a picture: the frames take one aria-label and hide their insides.

/** Inline style that sets the --d delay (and optionally --t duration) used by the lp-* classes. */
export const at = (ms: number, durationMs?: number) =>
  ({ "--d": `${ms}ms`, ...(durationMs ? { "--t": `${durationMs}ms` } : {}) }) as CSSProperties;

/** A phone with the app on it. `children` is the screen, under the status bar. */
export function Phone({
  label,
  children,
  className,
  screenClassName,
}: {
  label: string;
  children: ReactNode;
  className?: string;
  screenClassName?: string;
}) {
  return (
    <div
      role="img"
      aria-label={label}
      className={cx(
        "relative mx-auto w-[272px] shrink-0 rounded-[2.9rem] bg-ink p-[9px] shadow-[0_50px_90px_-35px_rgb(0_0_0/0.55),inset_0_0_0_1.5px_rgb(255_255_255/0.14)]",
        className,
      )}
    >
      <div
        aria-hidden
        className={cx("relative flex h-[560px] flex-col overflow-hidden rounded-[2.35rem] bg-paper text-ink", screenClassName)}
      >
        <StatusBar />
        <div className="relative min-h-0 flex-1">{children}</div>
      </div>
    </div>
  );
}

function StatusBar() {
  return (
    <div className="relative flex h-11 shrink-0 items-center justify-between px-6 pt-1 text-caption font-semibold">
      <span className="tabular-nums">9:41</span>
      {/* The camera cut-out. */}
      <span className="absolute top-2.5 left-1/2 h-[22px] w-[78px] -translate-x-1/2 rounded-full bg-ink" />
      <span className="flex items-center gap-1">
        <svg width="16" height="10" viewBox="0 0 16 10" fill="currentColor">
          <rect x="0" y="6" width="3" height="4" />
          <rect x="4.3" y="4" width="3" height="6" />
          <rect x="8.6" y="2" width="3" height="8" />
          <rect x="13" y="0" width="3" height="10" />
        </svg>
        <svg width="22" height="11" viewBox="0 0 22 11" fill="none">
          <rect x="0.5" y="0.5" width="18" height="10" stroke="currentColor" />
          <rect x="2" y="2" width="13" height="7" fill="currentColor" />
          <rect x="19.5" y="3.5" width="2" height="4" fill="currentColor" />
        </svg>
      </span>
    </div>
  );
}

/** A desktop browser window showing `url`. */
export function Browser({ url, label, children, className }: { url: string; label: string; children: ReactNode; className?: string }) {
  return (
    <div
      role="img"
      aria-label={label}
      className={cx("overflow-hidden rounded-2xl border border-ink bg-paper shadow-[0_30px_60px_-30px_rgb(0_0_0/0.35)]", className)}
    >
      <div aria-hidden className="flex items-center gap-3 border-b border-line bg-subtle px-3 py-2">
        <span className="flex gap-1.5">
          {[0, 1, 2].map((i) => (
            <span key={i} className="h-2.5 w-2.5 rounded-full border border-ink/30 bg-paper" />
          ))}
        </span>
        <span className="min-w-0 flex-1 truncate rounded-full border border-line bg-paper px-2 py-0.5 text-center font-mono text-eyebrow text-muted">
          {url}
        </span>
      </div>
      <div aria-hidden>{children}</div>
    </div>
  );
}

/** The app's top bar, as on the signed-in home screen. */
export function AppBar({ title, back }: { title?: string; back?: boolean }) {
  return (
    <div className="flex h-12 items-center justify-between border-b border-line px-4">
      {back ? (
        <span className="flex items-center gap-2 text-sm font-semibold">
          <span className="text-base">←</span>
          {title}
        </span>
      ) : (
        <span className="flex items-center gap-1.5">
          <LogoMark size={20} />
          <span className="text-[15px] font-semibold tracking-tighter">NimBill</span>
        </span>
      )}
      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-ink font-mono text-eyebrow font-semibold text-paper">
        CO
      </span>
    </div>
  );
}

/** The app's tab bar along the bottom, with `on` highlighted. */
export function MiniTabBar({ on = 0 }: { on?: number }) {
  return (
    <div className="absolute inset-x-0 bottom-0 grid grid-cols-5 border-t border-ink bg-paper pb-3">
      {TABS.map((t, i) => (
        <span
          key={t.href}
          className={cx(
            "flex h-12 flex-col items-center justify-center gap-0.5",
            i > 0 && "border-l border-line",
            i === on && "bg-ink text-paper",
          )}
        >
          <svg {...TAB_ICON} width={16} height={16}>
            {t.icon}
          </svg>
          <span className="font-mono text-[7.5px] font-semibold tracking-wider uppercase">{t.label}</span>
        </span>
      ))}
    </div>
  );
}

/**
 * One of several screens stacked in the same spot. The active one is shown and its lp-* parts play;
 * the ones before it have slid off to the left, the ones after wait on the right.
 */
export function Screen({
  index,
  current,
  children,
  className,
}: {
  index: number;
  current: number;
  children: ReactNode;
  className?: string;
}) {
  const active = index === current;
  return (
    <div
      data-active={active || undefined}
      className={cx(
        "lp-screen absolute inset-0 flex flex-col",
        active
          ? "translate-x-0 opacity-100"
          : index < current
            ? "pointer-events-none -translate-x-10 opacity-0"
            : "pointer-events-none translate-x-10 opacity-0",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** A number that counts up from zero each time `active` turns on. */
export function Counter({
  to,
  active,
  format,
  ms = 1200,
  delayMs = 0,
}: {
  to: number;
  active: boolean;
  format: (n: number) => string;
  ms?: number;
  delayMs?: number;
}) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(0);
  useEffect(() => {
    let frame = 0;
    if (!active || reduced) {
      frame = requestAnimationFrame(() => setShown(0));
      return () => cancelAnimationFrame(frame);
    }
    const start = performance.now() + delayMs;
    const tick = (now: number) => {
      const p = Math.max(0, Math.min(1, (now - start) / ms));
      setShown(to * (1 - Math.pow(1 - p, 3)));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active, reduced, to, ms, delayMs]);
  return <span className="tabular-nums">{format(reduced ? to : shown)}</span>;
}

/** Text that types itself out, a letter at a time, each time `active` turns on. */
export function Typer({
  text,
  active,
  delayMs = 0,
  speedMs = 45,
  caret = true,
}: {
  text: string;
  active: boolean;
  delayMs?: number;
  speedMs?: number;
  caret?: boolean;
}) {
  const reduced = useReducedMotion();
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!active || reduced) {
      const frame = requestAnimationFrame(() => setN(0));
      return () => cancelAnimationFrame(frame);
    }
    let i = 0;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      i += 1;
      setN(i);
      if (i < text.length) timer = setTimeout(next, speedMs);
    };
    timer = setTimeout(next, delayMs);
    return () => clearTimeout(timer);
  }, [active, reduced, text, delayMs, speedMs]);
  const count = reduced ? text.length : n;
  return (
    <>
      {text.slice(0, count)}
      {caret && active && count < text.length && (
        <span className="lp-caret ml-px inline-block h-[1em] w-px translate-y-[0.12em] bg-current" />
      )}
    </>
  );
}

/** A finger tap on a button: a ring that spreads out from the middle at `delayMs`. */
export function Tap({ delayMs }: { delayMs: number }) {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center">
      <span className="lp-ripple h-10 w-10 rounded-full bg-paper/60 mix-blend-difference" style={at(delayMs)} />
    </span>
  );
}

/** A small floating card beside a phone, like a notification. */
export function Chip({
  children,
  className,
  style,
  dark,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  dark?: boolean;
}) {
  return (
    <div
      aria-hidden
      className={cx(
        "rounded-xl border px-3 py-2 text-xs shadow-[0_18px_40px_-18px_rgb(0_0_0/0.45)]",
        dark ? "border-ink bg-ink text-paper" : "border-line bg-paper text-ink",
        className,
      )}
      style={style}
    >
      {children}
    </div>
  );
}

/** A square QR-like pattern. Decorative: it encodes nothing. */
export function FauxQr({
  seed = 7,
  cells = 21,
  className,
  animate,
}: {
  seed?: number;
  cells?: number;
  className?: string;
  animate?: boolean;
}) {
  // A tiny seeded generator, so the pattern is the same on the server and in the browser.
  let s = seed;
  const rand = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const finder = (x: number, y: number) => {
    const inBox = (ox: number, oy: number) => x >= ox && x < ox + 7 && y >= oy && y < oy + 7;
    const ring = (ox: number, oy: number) => {
      const dx = x - ox;
      const dy = y - oy;
      return dx === 0 || dy === 0 || dx === 6 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4);
    };
    for (const [ox, oy] of [
      [0, 0],
      [cells - 7, 0],
      [0, cells - 7],
    ])
      if (inBox(ox, oy)) return ring(ox, oy) ? 1 : 0;
    return -1;
  };
  const rects: ReactNode[] = [];
  for (let y = 0; y < cells; y++)
    for (let x = 0; x < cells; x++) {
      const f = finder(x, y);
      const on = f === -1 ? rand() > 0.52 : f === 1;
      if (on)
        rects.push(
          <rect
            key={`${x}-${y}`}
            x={x}
            y={y}
            width="1"
            height="1"
            className={animate ? "lp-fade" : undefined}
            style={animate ? at(150 + (x + y) * 28) : undefined}
          />,
        );
    }
  return (
    <svg viewBox={`0 0 ${cells} ${cells}`} className={className} shapeRendering="crispEdges" fill="currentColor">
      {rects}
    </svg>
  );
}
