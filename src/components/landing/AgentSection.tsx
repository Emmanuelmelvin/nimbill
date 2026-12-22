"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { AI_LOGOS, AiLogo } from "@/components/AiLogos";
import { buttonStyles, cx } from "@/components/ui";
import { useInView, useLoop, useOnScreen } from "@/lib/client/motion";
import { Typer, at } from "./screens";

// The dark band for AI assistants and developers: a chat where an assistant makes an invoice and
// checks a payment, the assistants it works with, and the webhook a store gets when it's paid.

const CHAT_MS = [11500, 700] as const;
const LOGO_MS = AI_LOGOS.map(() => 1800);

export function AgentSection() {
  const [ref, onScreen] = useOnScreen<HTMLDivElement>(0.3);
  const phase = useLoop(CHAT_MS, onScreen, 0);
  const active = onScreen && phase === 0;
  const logo = useLoop(LOGO_MS, onScreen, 0);
  const [headRef, headIn] = useInView<HTMLDivElement>(0.3);

  return (
    <section id="ai" className="relative scroll-mt-16 overflow-hidden border-b border-ink bg-ink text-paper">
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="lp-glow absolute -top-20 left-1/2 h-[28rem] w-[40rem] -translate-x-1/2 rounded-full bg-[#21bca5]/20 blur-3xl" />
        <div className="lp-glow absolute right-0 bottom-0 h-80 w-80 rounded-full bg-[#e9b213]/10 blur-3xl" style={at(-6000)} />
      </div>
      <div aria-hidden className="grid-bg-dark pointer-events-none absolute inset-0" />

      <div className="relative mx-auto w-full max-w-6xl px-4 py-20 sm:px-6 sm:py-28">
        <div ref={headRef} data-in={headIn || undefined} className="reveal mx-auto max-w-2xl text-center">
          <p className="font-mono text-eyebrow text-paper/60 uppercase">AI assistants &amp; developers</p>
          <h2 className="mt-4 text-4xl leading-[1.02] font-medium tracking-[-0.045em] sm:text-6xl">Ask for it in plain words.</h2>
          <p className="mx-auto mt-5 max-w-xl text-paper/70 sm:text-lg">
            Connect ChatGPT, Claude, Cursor or Grok to NimBill. Make invoices, see what&apos;s been paid and pay from an agent wallet you
            fund yourself.
          </p>
          <ul aria-label="Works with" className="mt-8 flex flex-wrap items-center justify-center gap-2">
            {AI_LOGOS.map((l, i) => (
              <li
                key={l.key}
                className={cx(
                  "flex items-center gap-2 rounded-xl border px-3 py-2 text-sm transition-[background-color,border-color,color] duration-500",
                  i === logo ? "border-paper bg-paper text-ink" : "border-paper/20 text-paper/70",
                )}
              >
                <span aria-hidden>
                  <AiLogo logo={l} size={18} />
                </span>
                {l.name}
              </li>
            ))}
          </ul>
        </div>

        <div ref={ref} className="mt-14 grid gap-4 lg:grid-cols-[1.25fr_1fr]">
          <Chat active={active} />
          <Webhook active={active} />
        </div>

        <div className="mt-10 flex flex-wrap justify-center gap-3">
          <Link href="/ai" className={buttonStyles({ variant: "secondary", className: "border-paper" })}>
            Connect your assistant
          </Link>
          <Link href="/docs" className={buttonStyles({ variant: "ghost", className: "text-paper hover:bg-paper/10" })}>
            Read the docs →
          </Link>
        </div>
      </div>
    </section>
  );
}

function Bubble({ me, children, d }: { me?: boolean; children: ReactNode; d: number }) {
  return (
    <div className={cx("lp-in flex", me ? "justify-end" : "justify-start")} style={at(d)}>
      <div
        className={cx(
          "max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm",
          me ? "bg-paper text-ink" : "border border-paper/15 bg-paper/5 text-paper",
        )}
      >
        {children}
      </div>
    </div>
  );
}

function Chat({ active }: { active: boolean }) {
  return (
    <div
      role="img"
      aria-label="A chat: someone asks their assistant to invoice Acme Ltd $400 for a logo, due Friday. The assistant makes the invoice with NimBill and shares the link, then confirms that Tunde Bello paid."
      className="overflow-hidden rounded-2xl border border-paper/15 bg-ink-soft/60 backdrop-blur"
    >
      <div aria-hidden className="flex items-center justify-between border-b border-paper/15 px-4 py-3">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <span className="h-2 w-2 rounded-full bg-[#21bca5]" />
          Your assistant · NimBill connected
        </span>
        <span className="font-mono text-eyebrow text-paper/50 uppercase">Chat</span>
      </div>
      <div aria-hidden data-active={active || undefined} className="min-h-[420px] space-y-3 p-4 sm:p-5">
        <div className="flex justify-end">
          <div className="max-w-[85%] bg-paper px-3.5 py-2.5 text-sm text-ink">
            <Typer text="Invoice Acme Ltd $400 for the logo, due Friday." active={active} delayMs={300} speedMs={32} />
          </div>
        </div>
        <div className="lp-in flex items-center gap-2 font-mono text-eyebrow text-paper/60" style={at(2200)}>
          <span className="rounded-full border border-paper/25 px-1.5 py-0.5">NimBill</span>
          Making the invoice…
        </div>
        <Bubble d={3000}>
          Done. Here&apos;s the invoice for Acme Ltd:
          <span className="lp-pop mt-2 block rounded-xl border border-paper/25 bg-paper/5 p-3" style={at(3300)}>
            <span className="flex items-center justify-between font-mono text-eyebrow text-paper/60 uppercase">
              <span>INV-0043</span>
              <span>Due Friday</span>
            </span>
            <span className="mt-1 flex items-baseline justify-between">
              <span className="font-semibold">Logo design</span>
              <span className="text-title">$400.00</span>
            </span>
            <span className="mt-1 block truncate font-mono text-eyebrow text-paper/70 underline">nimbill.app/i/p3x8w2</span>
          </span>
        </Bubble>
        <div className="flex justify-end">
          <div className="lp-in max-w-[85%] bg-paper px-3.5 py-2.5 text-sm text-ink" style={at(5200)}>
            <Typer text="Has Tunde paid yet?" active={active} delayMs={5400} speedMs={40} />
          </div>
        </div>
        <Bubble d={7000}>Yes. Tunde Bello paid ₦185,000 today at 10:42, checked on the blockchain. Want the receipt?</Bubble>
      </div>
    </div>
  );
}

const EVENT = [
  ["{", ""],
  ['  "type": ', '"invoice.paid",'],
  ['  "id": ', '"evt_9k2m…",'],
  ['  "data": {', ""],
  ['    "invoice": {', ""],
  ['      "id": ', '"p3x8w2",'],
  ['      "total": ', '"400.00",'],
  ['      "currency": ', '"USD",'],
  ['      "status": ', '"paid"'],
  ["    }", ""],
  ["  }", ""],
  ["}", ""],
];

function Webhook({ active }: { active: boolean }) {
  return (
    <div
      data-active={active || undefined}
      className="flex flex-col overflow-hidden rounded-2xl border border-paper/15 bg-ink-soft/60 backdrop-blur"
    >
      <div className="flex items-center justify-between border-b border-paper/15 px-4 py-3">
        <span className="text-sm font-semibold">Pay with NimBill, for online stores</span>
        <span className="font-mono text-eyebrow text-paper/50 uppercase">Webhook</span>
      </div>
      <p className="px-4 pt-4 text-sm text-paper/70">
        Your store makes a signed invoice and gets this the moment it&apos;s paid. No API key: one secret signs both ways.
      </p>
      <pre
        aria-label="An invoice.paid webhook event"
        className="m-4 flex-1 overflow-x-auto rounded-2xl border border-paper/10 bg-ink p-4 font-mono text-caption leading-6"
      >
        {EVENT.map(([key, value], i) => (
          <span key={i} className="lp-in block" style={at(3600 + i * 110)}>
            <span className="text-paper/60">{key}</span>
            <span className="text-[#7fe3d3]">{value}</span>
          </span>
        ))}
      </pre>
      <p
        className="lp-pop mx-4 mb-4 inline-flex items-center gap-2 self-start rounded-full border border-paper/25 px-2 py-1 font-mono text-eyebrow"
        style={at(5200)}
      >
        <span className="h-1.5 w-1.5 bg-[#21bca5]" />
        200 OK · order #1182 marked paid
      </p>
    </div>
  );
}
