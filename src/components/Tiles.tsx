"use client";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { useState, type ReactNode } from "react";
import type { Bucket } from "@/lib/earnings";
import { boardPath } from "@/lib/board";
import { formatTag } from "@/lib/tags";
import { Button, CopyButton, Eyebrow, cardStyles, cx, useCanShare, useOrigin, withCoins } from "./ui";

/**
 * Building blocks for the Bento screens (home, board, wallet): tiles on the app's tinted canvas.
 * A screen is a `TileGrid` of `Tile`s; one tile per screen leads, in the accent tone.
 */

/** Two columns on phones, four on computers. */
export function TileGrid({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("grid grid-cols-2 gap-3 lg:grid-cols-4", className)}>{children}</div>;
}

type TileProps = {
  tone?: "tile" | "accent" | "warning";
  /** Grid placement, e.g. "col-span-2 lg:row-span-2". */
  className?: string;
  children: ReactNode;
  /** The whole tile opens this page. Leave it out when the tile has its own buttons. */
  href?: string;
  label?: string;
};

export function Tile({ tone = "tile", className, children, href, label }: TileProps) {
  const cls = cardStyles({ tone, padding: "sm", className: cx("relative min-w-0", className) });
  if (!href) return <section className={cls}>{children}</section>;
  return (
    <Link
      href={href}
      aria-label={label}
      className={cx(cls, "block transition-[border-color] duration-150 hover:border-edge", tone === "accent" && "hover:border-accent")}
    >
      {children}
    </Link>
  );
}

/** A tile's label, with an optional link or note at the right. */
export function TileHead({ label, aside, onAccent }: { label: ReactNode; aside?: ReactNode; onAccent?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-2">
      {onAccent ? (
        // Plain text: the gold NIM logo that Eyebrow adds would vanish on the dark theme's gold tile.
        <p className="font-mono text-eyebrow text-on-accent/70 uppercase">{label}</p>
      ) : (
        <Eyebrow>{label}</Eyebrow>
      )}
      {aside}
    </div>
  );
}

/** A tile's main figure. Big amounts drop their unit to the next line rather than overflow. */
export function TileValue({ children, size = "md" }: { children: ReactNode; size?: "md" | "lg" }) {
  return (
    <p className={cx("mt-2 break-words tabular-nums", size === "lg" ? "text-display-md" : "text-title-lg")}>
      {withCoins(children, { wrapUnit: true })}
    </p>
  );
}

/** The line under a tile's figure. */
export function TileSub({ children, onAccent }: { children: ReactNode; onAccent?: boolean }) {
  return <p className={cx("mt-1 text-caption", onAccent ? "text-on-accent/70" : "text-muted")}>{withCoins(children)}</p>;
}

/** The small round arrow in a tile's corner that says "this opens". */
export function TileArrow({ onAccent }: { onAccent?: boolean }) {
  return (
    <span
      aria-hidden
      className={cx(
        "flex h-8 w-8 shrink-0 items-center justify-center rounded-full border",
        onAccent ? "border-on-accent/30" : "border-line",
      )}
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square">
        <path d="M7 17L17 7M9 7h8v8" />
      </svg>
    </span>
  );
}

/** Earnings bars for the accent tile: one per day, tallest = best day. Decorative; the figure says it. */
export function MiniBars({ buckets, className }: { buckets: Bucket[]; className?: string }) {
  const max = Math.max(...buckets.map((b) => b.usd), 0);
  return (
    <div aria-hidden className={cx("flex h-16 items-end gap-[3px]", className)}>
      {buckets.map((b) => (
        <span
          key={b.start}
          className="min-w-0 flex-1 rounded-t-[2px] bg-on-accent/85"
          style={{ height: max > 0 && b.usd > 0 ? `max(3px, ${(b.usd / max) * 100}%)` : "2px", opacity: b.usd > 0 ? 1 : 0.25 }}
        />
      ))}
    </div>
  );
}

/** A progress ring, for the goal tile. */
export function Ring({ fraction, size = 56, label }: { fraction: number; size?: number; label: string }) {
  const stroke = Math.round(size / 7.5);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} className="shrink-0 -rotate-90">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-subtle" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - Math.min(1, Math.max(0, fraction)))}
        className="stroke-accent motion-safe:transition-[stroke-dashoffset] motion-safe:duration-700"
      />
    </svg>
  );
}

/** Two-letter initials for a list row's badge. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const two = parts.length > 1 ? parts[0][0] + parts[1][0] : (parts[0] ?? "?").slice(0, 2);
  return two.toUpperCase();
}

/** A row in a tile's list: initials, two lines of text, and a figure at the right. */
export function TileRow({ title, sub, value, href }: { title: ReactNode; sub: ReactNode; value: ReactNode; href?: string }) {
  const name = typeof title === "string" ? title : "";
  const body = (
    <>
      <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-subtle text-caption font-semibold">
        {initials(name)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body-sm font-medium">{withCoins(title)}</span>
        <span className="block truncate text-caption text-muted">{withCoins(sub)}</span>
      </span>
      <span className="shrink-0 text-right font-mono text-label tabular-nums">{withCoins(value)}</span>
    </>
  );
  const cls = "flex min-h-14 items-center gap-3 border-t border-line py-2.5";
  return (
    <li>
      {href ? (
        <Link href={href} className={cx(cls, "-mx-2 rounded-lg px-2 transition-colors duration-150 hover:bg-subtle")}>
          {body}
        </Link>
      ) : (
        <div className={cls}>{body}</div>
      )}
    </li>
  );
}

/** The merchant's pay link as a tile: a small QR code, the tag, and a share or copy button. */
export function PayLinkTile({ tag, className }: { tag: string; className?: string }) {
  const origin = useOrigin();
  const url = `${origin}${boardPath(tag)}`;
  const handle = formatTag(tag);
  const canShare = useCanShare();
  const [shareError, setShareError] = useState(false);
  return (
    <Tile className={cx("flex flex-col gap-3", className)}>
      <div className="flex items-center gap-3">
        {/* The QR code keeps its own white square, so it scans in the dark theme too. */}
        <div className="shrink-0 rounded-lg bg-white p-1" aria-hidden>
          <QRCodeSVG value={url || boardPath(tag)} size={44} level="M" />
        </div>
        <Eyebrow>Pay link</Eyebrow>
      </div>
      <p className="truncate font-mono text-label font-semibold" title={handle}>
        {handle}
      </p>
      {canShare ? (
        <Button
          size="sm"
          block
          className="mt-auto min-h-10"
          aria-label="Share your pay link"
          onClick={async () => {
            setShareError(false);
            try {
              await navigator.share({ text: `Pay me on NimBill: ${handle}`, url });
            } catch (e) {
              // Closing the share sheet is not an error.
              if ((e as Error).name !== "AbortError") setShareError(true);
            }
          }}
        >
          {shareError ? "Try again" : "Share"}
        </Button>
      ) : (
        <CopyButton text={url} label="Copy link" size="sm" block className="mt-auto min-h-10" />
      )}
    </Tile>
  );
}
