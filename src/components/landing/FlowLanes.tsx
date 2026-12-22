"use client";
import type { CSSProperties, ReactNode } from "react";
import { CoinText, cx } from "@/components/ui";
import { useInView } from "@/lib/client/motion";

// "How it works" as three lanes, one per party: you, your client and the blockchain. The steps
// light up left to right as the section scrolls into view, so you can follow the job across.

type Lane = "you" | "client" | "chain";
const LANES: { id: Lane; label: string }[] = [
  { id: "you", label: "You" },
  { id: "client", label: "Your client" },
  { id: "chain", label: "Blockchain" },
];

/** Each step sits in one lane and one of four columns; `n` is its place in the story. */
const STEPS: { n: number; lane: Lane; col: 1 | 2 | 3 | 4; title: string; text: string }[] = [
  { n: 2, lane: "client", col: 2, title: "Opens the link", text: "On WhatsApp, by email or from a QR code. No account needed." },
  { n: 3, lane: "client", col: 3, title: "Pays from their wallet", text: "NIM or USDT at the live rate, locked for 5 minutes." },
  { n: 4, lane: "chain", col: 3, title: "NimBill checks it", text: "The payment is matched to its transaction on-chain." },
  { n: 5, lane: "you", col: 4, title: "Paid · ₦185,000", text: "Straight into your wallet. NimBill emails you the receipt." },
];

const STEP_MS = 450;
const at = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

export function FlowLanes() {
  const [ref, inView] = useInView<HTMLDivElement>(0.25);
  return (
    <div ref={ref} data-in={inView || undefined}>
      {/* Wide screens: the lanes as rows, the steps placed along them. */}
      <div className="hidden md:block">
        {LANES.map((lane) => (
          <div
            key={lane.id}
            className="grid min-h-28 grid-cols-[8rem_repeat(4,minmax(0,1fr))] items-center gap-4 border-t border-paper/10 py-5"
          >
            <p className="text-title-sm text-paper/60">{lane.label}</p>
            {lane.id === "you" && (
              <div className="col-span-2 col-start-2 row-start-1">
                <Composer />
              </div>
            )}
            {STEPS.filter((s) => s.lane === lane.id).map((s) => (
              <div key={s.n} className="row-start-1" style={{ gridColumnStart: s.col + 1 }}>
                <Step {...s} />
              </div>
            ))}
          </div>
        ))}
        <div className="border-t border-paper/10" />
      </div>

      {/* Phones: one column, each step marked with its lane. */}
      <ol className="space-y-3 md:hidden">
        <li>
          <p className="mb-2 text-label text-paper/60">You</p>
          <Composer />
        </li>
        {STEPS.map((s) => (
          <li key={s.n}>
            <p className="mb-2 text-label text-paper/60">{LANES.find((l) => l.id === s.lane)!.label}</p>
            <Step {...s} />
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Step 1: the invoice as you'd type it, with the parts the app fills in shown as chips. */
function Composer() {
  return (
    <div
      role="img"
      aria-label="1. You write the invoice: Tunde, logo and brand kit, ₦185,000, due Friday, and send the link."
      className="reveal rounded-3xl border border-paper/15 bg-ink-soft p-5"
      style={at(0)}
    >
      <p className="text-title-lg text-paper">
        Invoice <Pill>Tunde</Pill> for <Pill>Logo and brand kit</Pill> <Pill mono>₦185,000</Pill>, due <Pill>Friday</Pill>
      </p>
      <div className="mt-4 flex items-center justify-between gap-3">
        <span className="flex items-center gap-3">
          <Num n={1} />
          <span className="font-mono text-eyebrow text-paper/60 uppercase">
            <CoinText>Paid in NIM or USDT</CoinText>
          </span>
        </span>
        <span className="flex h-11 items-center gap-2 rounded-full bg-paper px-4 text-label text-ink">
          Send link
          <span aria-hidden>↗</span>
        </span>
      </div>
    </div>
  );
}

function Pill({ children, mono }: { children: ReactNode; mono?: boolean }) {
  return (
    <span className={cx("inline-block rounded-xl bg-paper/10 px-2 py-0.5 whitespace-nowrap", mono && "font-mono tabular-nums")}>
      {children}
    </span>
  );
}

function Step({ n, title, text }: { n: number; title: string; text: string }) {
  return (
    <div className="reveal flex gap-3" style={at((n - 1) * STEP_MS)}>
      <Num n={n} />
      <div className="min-w-0">
        <p className="text-title-sm text-paper">
          <CoinText>{title}</CoinText>
        </p>
        <p className="mt-1 text-body-sm text-paper/60">
          <CoinText>{text}</CoinText>
        </p>
      </div>
    </div>
  );
}

/** A step's number in a small ring. */
function Num({ n }: { n: number }) {
  return (
    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-paper/30 font-mono text-caption text-paper tabular-nums">
      {n}
    </span>
  );
}
