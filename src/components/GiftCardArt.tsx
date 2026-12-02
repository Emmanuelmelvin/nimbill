"use client";
import { useState, type CSSProperties, type ReactNode } from "react";
import { formatFiat } from "@/lib/currencies";
import { GIFT_CARD_DESIGNS, giftCardDesign, type GiftCardDesign } from "@/lib/gift-card-designs";
import { cx } from "./ui";

// Gift cards are the one colourful, rounded thing in NimBill: they should feel like a present, not
// a form. A gift card wears one of the designs in lib/gift-card-designs.ts, wrapped in a ribbon
// with a bow, and comes fanned out with two more cards behind it. A prepaid balance is the same
// card unwrapped: white, ruled like a ledger, stamped PREPAID.
//
// The app turns rounded corners off everywhere (globals.css). Arbitrary radius utilities still work,
// since utilities win over the base layer; they are only used for gift cards.

export type GiftCardArtProps = {
  kind: "gift_card" | "prepaid";
  merchantName: string;
  currency: string;
  amount: string | number;
  balance: string | number;
  /** The whole code ("GIFT-ABCD-…"), or null to show only its last four characters. */
  code?: string | null;
  last4?: string | null;
  /** "pending": bought but not paid for yet. */
  status?: "pending" | "active";
  /** Some of the balance sits on an invoice that isn't paid yet (it comes back if that isn't paid). */
  onHold?: boolean;
  /** Gift cards: who it's for. Prepaid balances: the client. */
  holder?: string | null;
  /** A design id from lib/gift-card-designs.ts (gift cards only). */
  design?: string | null;
  size?: "md" | "sm";
  /** Fan two more cards out behind this one. */
  stacked?: boolean;
  className?: string;
};

const RADIUS = { md: "rounded-[18px]", sm: "rounded-[12px]" } as const;

/** A bow, drawn so it sits on a ribbon crossing. */
export function Bow({ fill, stroke, className, style }: { fill: string; stroke: string; className?: string; style?: CSSProperties }) {
  return (
    <svg aria-hidden viewBox="0 0 48 34" className={className} style={style}>
      <g stroke={stroke} strokeWidth="2" strokeLinejoin="round" fill={fill}>
        <path d="M24 15C17 3 4 4 7 15c-3 11 10 12 17 0z" />
        <path d="M24 15c7-12 20-11 17 0 3 11-10 12-17 0z" />
        <path d="M22 18l-7 14h4l5-11M26 18l7 14h-4l-5-11" />
        <rect x="20.5" y="11" width="7" height="8" rx="2" />
      </g>
      <path d="M11 13c3-2 7-1 10 2M37 13c-3-2-7-1-10 2" stroke={stroke} strokeWidth="1.2" fill="none" opacity="0.7" />
    </svg>
  );
}

const face = (d: GiftCardDesign): CSSProperties => ({
  backgroundImage: `${d.pattern}, ${d.background}`,
  backgroundSize: "9px 9px, 100% 100%",
  color: d.text,
});
const LEDGER: CSSProperties = {
  backgroundImage: "repeating-linear-gradient(to bottom, transparent 0 15px, var(--color-line) 15px 16px)",
};

function Stamp({ children }: { children: ReactNode }) {
  return (
    <span className="absolute top-1/2 left-1/2 z-20 -translate-x-1/2 -translate-y-1/2 -rotate-12 rounded-[6px] border-2 border-ink bg-paper px-3 py-1 font-mono text-xs font-bold tracking-[0.2em] whitespace-nowrap text-ink uppercase shadow-sm">
      {children}
    </span>
  );
}

/** The two cards fanned out behind the front one. */
function BackCards({ colors, size }: { colors: [string, string]; size: "md" | "sm" }) {
  return (
    <>
      <div
        aria-hidden
        className={cx("absolute inset-0 origin-bottom-left border border-ink/20", RADIUS[size])}
        style={{ background: colors[0], transform: "translate(-2%, 1%) rotate(-4deg)" }}
      />
      <div
        aria-hidden
        className={cx("absolute inset-0 origin-bottom-right border border-ink/20", RADIUS[size])}
        style={{ background: colors[1], transform: "translate(2%, 2%) rotate(3deg)" }}
      />
    </>
  );
}

/** The card itself. */
export function GiftCardArt({
  kind,
  merchantName,
  currency,
  amount,
  balance,
  code,
  last4,
  status = "active",
  onHold = false,
  holder,
  design,
  size = "md",
  stacked = size === "md",
  className,
}: GiftCardArtProps) {
  const gift = kind === "gift_card";
  const d = giftCardDesign(design);
  const sm = size === "sm";
  const left = Number(balance);
  const usedUp = status === "active" && left <= 0;
  const partly = status === "active" && left > 0 && left < Number(amount);
  const shownCode = code ?? (last4 ? `GIFT-••••-${last4}` : null);
  const label = gift ? "Gift card" : "Prepaid balance";
  const soft: CSSProperties = gift ? { color: d.soft } : {};

  return (
    <figure aria-label={`${label} from ${merchantName}`} className={cx("relative", stacked && "mx-3 mt-8 mb-5", className)}>
      {stacked && <BackCards colors={gift ? d.back : ["#1f2348", "#f5f5f5"]} size={size} />}
      <div
        className={cx(
          "relative aspect-[1.586/1] overflow-hidden shadow-[0_12px_28px_-14px_rgb(0_0_0/0.55)]",
          RADIUS[size],
          gift ? "border border-ink/10" : "border-2 border-ink bg-paper text-ink",
          sm ? "p-3" : "p-4 sm:p-5",
        )}
        style={gift ? face(d) : LEDGER}
      >
        {gift ? (
          <>
            {/* A light sheen across the card. */}
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0"
              style={{ background: "linear-gradient(115deg, transparent 35%, rgb(255 255 255 / 0.22) 48%, transparent 62%)" }}
            />
            {/* The ribbon: one band down, one across, and the bow where they cross. */}
            <div
              aria-hidden
              className={cx("absolute inset-y-0", sm ? "right-[15%] w-2" : "right-[16%] w-3")}
              style={{ background: d.ribbon }}
            />
            <div aria-hidden className={cx("absolute inset-x-0 top-[30%]", sm ? "h-2" : "h-3")} style={{ background: d.ribbon }} />
            <Bow
              fill={d.ribbon}
              stroke={d.bowStroke}
              className={cx("absolute drop-shadow-sm", sm ? "w-12" : "w-20")}
              style={{ right: sm ? "calc(15% + 4px)" : "calc(16% + 6px)", top: "calc(30% + 6px)", transform: "translate(50%, -55%)" }}
            />
          </>
        ) : (
          <span
            aria-hidden
            className={cx(
              "absolute top-3 right-3 rotate-6 rounded-[6px] border-2 border-ink bg-paper font-mono font-bold tracking-[0.2em] uppercase",
              sm ? "px-1.5 py-0.5 text-[9px]" : "px-2 py-1 text-[11px]",
            )}
          >
            Prepaid
          </span>
        )}

        <div className="relative z-10 flex h-full flex-col justify-between">
          <div className={cx("min-w-0", gift ? "max-w-[62%]" : "max-w-[70%]")}>
            <span className={cx("block truncate font-bold tracking-tight", sm ? "text-sm" : "text-lg")}>{merchantName}</span>
            <span
              className={cx("block font-mono tracking-[0.18em] uppercase", sm ? "text-[8px]" : "text-[10px]", !gift && "text-muted")}
              style={soft}
            >
              {label}
            </span>
          </div>

          <div className={cx("min-w-0", gift && "max-w-[70%]")}>
            <span
              className={cx("block font-mono tracking-wider uppercase", sm ? "text-[8px]" : "text-[10px]", !gift && "text-muted")}
              style={soft}
            >
              {status === "pending" ? "Worth" : partly ? "Left to spend" : "Balance"}
            </span>
            <span className={cx("block font-bold tracking-tight tabular-nums", sm ? "text-xl" : "text-3xl sm:text-4xl")}>
              {formatFiat(status === "pending" ? amount : left, currency)}
            </span>
            {partly && !sm && (
              <span className={cx("block text-xs tabular-nums", !gift && "text-muted")} style={soft}>
                of {formatFiat(amount, currency)}
              </span>
            )}
          </div>

          <div className="flex items-end justify-between gap-3">
            <span className={cx("block min-w-0 truncate font-mono tracking-wider", sm ? "text-[9px]" : "text-xs sm:text-sm")}>
              {shownCode}
            </span>
            {holder && !sm && (
              <span className={cx("block max-w-[40%] truncate text-right text-xs", !gift && "text-muted")} style={soft}>
                {gift ? "For " : ""}
                {holder}
              </span>
            )}
          </div>
        </div>

        {status === "pending" && <Stamp>Waiting for payment</Stamp>}
        {usedUp && <Stamp>{onHold ? "On an invoice" : "Used up"}</Stamp>}
      </div>
    </figure>
  );
}

/**
 * Several cards in a wallet: each one tucked behind the next so only its top edge shows, the last
 * one in full. Tapping a card pulls it to the front; `renderDetails` shows what goes under it.
 */
export function GiftCardStack<T extends { id: string }>({
  items,
  card,
  renderDetails,
  label,
}: {
  items: T[];
  card: (item: T) => Omit<GiftCardArtProps, "size" | "stacked">;
  renderDetails: (item: T) => ReactNode;
  label: string;
}) {
  const [openId, setOpenId] = useState<string>(items[0]?.id ?? "");
  const open = items.find((i) => i.id === openId) ?? items[0];
  if (!open) return null;
  // The open card goes last, so it sits on top and shows in full.
  const ordered = [...items.filter((i) => i.id !== open.id), open];
  return (
    <div className="space-y-4">
      <ul aria-label={label} className="relative">
        {ordered.map((item, i) => {
          const last = i === ordered.length - 1;
          const art: GiftCardArtProps = card(item);
          return (
            <li
              key={item.id}
              // Each card behind shows a 4.25rem strip; the open one is the full card.
              className={cx("relative", !last && "-mb-[calc(63%_-_4.25rem)]")}
              style={{ zIndex: i + 1 }}
            >
              <button
                type="button"
                onClick={() => setOpenId(item.id)}
                aria-pressed={last}
                aria-label={`${art.kind === "prepaid" ? "Prepaid balance" : "Gift card"} ending ${art.last4 ?? ""}`}
                className={cx(
                  "block w-full rounded-[18px] text-left transition-transform duration-300",
                  last ? "cursor-default" : "cursor-pointer hover:-translate-y-2",
                )}
              >
                <GiftCardArt {...art} stacked={false} />
              </button>
            </li>
          );
        })}
      </ul>
      <div key={open.id} className="animate-[pop_.3s_ease-out]">
        {renderDetails(open)}
      </div>
    </div>
  );
}

/** Pick how a gift card looks: a row of little cards in each design. */
export function DesignPicker({
  value,
  onChange,
  name = "gift-card-design",
}: {
  value: string;
  onChange: (id: string) => void;
  name?: string;
}) {
  return (
    <fieldset>
      <legend className="text-sm font-semibold">Card design</legend>
      <div className="mt-2 grid grid-cols-3 gap-2 min-[420px]:grid-cols-6">
        {GIFT_CARD_DESIGNS.map((d) => {
          const on = d.id === value;
          return (
            <label key={d.id} className="group flex cursor-pointer flex-col items-center gap-1">
              <input type="radio" name={name} value={d.id} checked={on} onChange={() => onChange(d.id)} className="peer sr-only" />
              <span
                aria-hidden
                className={cx(
                  "relative block aspect-[1.586/1] w-full overflow-hidden rounded-[8px] border transition-transform peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink",
                  on ? "-translate-y-0.5 border-ink ring-2 ring-ink ring-offset-2" : "border-ink/20 group-hover:-translate-y-0.5",
                )}
                style={face(d)}
              >
                <span className="absolute inset-y-0 right-[18%] w-1" style={{ background: d.ribbon }} />
                <span className="absolute inset-x-0 top-[32%] h-1" style={{ background: d.ribbon }} />
              </span>
              <span className={cx("text-xs", on ? "font-semibold" : "text-muted")}>{d.name}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/** A paper gift tag on a string: who the card is for, and the giver's note. */
export function GiftTag({ to, message, from }: { to?: string | null; message?: string | null; from?: string | null }) {
  if (!to && !message) return null;
  return (
    <div className="flex items-start pl-6">
      {/* The string from the bow to the tag. */}
      <svg aria-hidden width="28" height="40" viewBox="0 0 28 40" className="-mr-1 shrink-0 text-ink">
        <path d="M2 0c2 14 10 22 24 26" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 3" />
      </svg>
      <div
        className="relative mt-4 min-w-0 flex-1 rounded-r-[10px] border border-ink bg-[#fffaf0] py-3 pr-4 pl-8"
        style={{ clipPath: "polygon(14px 0, 100% 0, 100% 100%, 14px 100%, 0 50%)" }}
      >
        <span aria-hidden className="absolute top-1/2 left-4 h-2.5 w-2.5 -translate-y-1/2 rounded-full border border-ink" />
        {to && (
          <span className="block font-mono text-[10px] tracking-wider text-muted uppercase">
            To <span className="font-sans text-sm font-semibold tracking-normal text-ink normal-case">{to}</span>
          </span>
        )}
        {message && <span className="mt-1 block font-serif text-base break-words italic">&ldquo;{message}&rdquo;</span>}
        {from && <span className="mt-1 block text-right font-mono text-[10px] tracking-wider text-muted uppercase">From {from}</span>}
      </div>
    </div>
  );
}

/** A small square picture for a gift card product that has no picture of its own. */
export function GiftTile({ design, className }: { design?: string | null; className?: string }) {
  const d = giftCardDesign(design);
  return (
    <span
      aria-hidden
      className={cx("relative flex aspect-square shrink-0 overflow-hidden rounded-[10px] border border-ink/20", className)}
      style={face(d)}
    >
      <span className="absolute inset-y-0 left-1/2 w-[12%] -translate-x-1/2" style={{ background: d.ribbon }} />
      <span className="absolute inset-x-0 top-1/2 h-[12%] -translate-y-1/2" style={{ background: d.ribbon }} />
      <Bow fill={d.ribbon} stroke={d.bowStroke} className="absolute top-1/2 left-1/2 w-[72%] -translate-x-1/2 -translate-y-[62%]" />
    </span>
  );
}
