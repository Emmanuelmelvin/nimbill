"use client";
import { Fragment, useMemo, type ReactNode } from "react";
import { CoinText, LogoMark, cx } from "@/components/ui";
import { ChainLogo, TokenLogo } from "@/components/withdraw/logos";
import { useLoop, useOnScreen } from "@/lib/client/motion";
import type { ChainId } from "@/lib/withdraw/chains";
import { Browser, Counter, FauxQr, Tap, Typer, at } from "./screens";

// The features grid: one tile per thing NimBill does, each with a small screen of it that plays
// while the tile is on screen and replays every few seconds.

/** One tile. Its picture gets `active`, on for `loopMs` and then briefly off, so it replays. */
function Tile({
  title,
  text,
  loopMs = 6500,
  className,
  visualClassName,
  children,
}: {
  title: string;
  text: ReactNode;
  loopMs?: number;
  className?: string;
  visualClassName?: string;
  children: (active: boolean) => ReactNode;
}) {
  const [ref, onScreen] = useOnScreen<HTMLDivElement>(0.35);
  const timeline = useMemo(() => [loopMs, 600], [loopMs]);
  const phase = useLoop(timeline, onScreen, 0);
  const active = onScreen && phase === 0;
  return (
    <div
      ref={ref}
      className={cx(
        "group flex flex-col overflow-hidden rounded-2xl border border-line bg-paper transition-colors hover:border-ink",
        className,
      )}
    >
      <div className="p-6 pb-0">
        <h3 className="text-xl font-semibold tracking-tight">{title}</h3>
        <p className="mt-1.5 text-sm text-muted">{text}</p>
      </div>
      <div
        aria-hidden
        data-active={active || undefined}
        className={cx("relative mt-6 flex min-h-[230px] flex-1 items-center justify-center overflow-hidden bg-subtle p-5", visualClassName)}
      >
        {/* Remounted on each pass, so pictures with their own steps start over too. */}
        <Fragment key={String(active)}>{children(active)}</Fragment>
      </div>
    </div>
  );
}

export function FeatureGrid() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Tile
        title="Your own pay link"
        text="One page for everything you sell. Visitors pick products or type their own amount, and the order lands on your board."
        className="sm:col-span-2"
        loopMs={7600}
      >
        {(active) => <PayLinkScreen active={active} />}
      </Tile>
      <Tile
        title="Cheques that never bounce"
        text={<CoinText>Put NIM in a link or QR code. Lock it to one @tag, or let the first person to open it cash it.</CoinText>}
      >
        {() => <ChequeScreen />}
      </Tile>

      <Tile
        title="Invoices on a schedule"
        text="Send one on a date you pick, or every week, month, quarter or year. NimBill sends each one for you."
      >
        {() => <ScheduleScreen />}
      </Tile>
      <Tile title="Send by @tag" text="Pay anyone on NimBill by their tag instead of a long wallet address. Wallet to wallet, in seconds.">
        {(active) => <SendScreen active={active} />}
      </Tile>
      <Tile
        title="Know the moment you're paid"
        text="Remind clients in one tap. NimBill emails you when an invoice is paid, with the receipt."
      >
        {() => <EmailScreen />}
      </Tile>

      <Tile
        title="Goals and staking"
        text={<CoinText>Set a target for what you earn. Stake your NIM with a top-rated pool in one tap.</CoinText>}
      >
        {(active) => <GoalScreen active={active} />}
      </Tile>
      <Tile
        title="Withdraw your way"
        text={<CoinText>Turn NIM into USDC or USDT on the network you use. It goes to your own wallet.</CoinText>}
        loopMs={7200}
      >
        {(active) => <WithdrawScreen active={active} />}
      </Tile>
      <Tile title="Receipts for your accountant" text="The rate used, both addresses and a link to the transaction. Download it as a PDF.">
        {() => <ReceiptScreen />}
      </Tile>

      <Tile
        title="Paid means paid"
        text="NimBill reads every payment from the blockchain and checks all of this before an invoice is marked paid. A screenshot of a payment is never enough."
        className="sm:col-span-2 lg:col-span-3"
        loopMs={6000}
      >
        {() => <VerifyScreen />}
      </Tile>
    </div>
  );
}

// ── Pay link ─────────────────────────────────────────────────────────────

const PAYLINK_MS = [900, 900, 900, 1000, 1100, 2800] as const;
const PRODUCTS = [
  { name: "Party jollof tray", price: 15000 },
  { name: "Small chops box", price: 8500 },
  { name: "Zobo, 1 litre", price: 2500 },
];
// How many of each product are in the basket at each step.
const BASKETS = [
  [0, 0, 0],
  [1, 0, 0],
  [1, 1, 0],
  [2, 1, 0],
  [2, 1, 1],
  [2, 1, 1],
];
const naira = (n: number) => `₦${Math.round(n).toLocaleString("en-US")}`;

function PayLinkScreen({ active }: { active: boolean }) {
  const step = useLoop(PAYLINK_MS, active);
  const basket = BASKETS[step];
  const total = basket.reduce((s, q, i) => s + q * PRODUCTS[i].price, 0);
  const paid = step === PAYLINK_MS.length - 1;
  return (
    <div className="grid w-full max-w-2xl gap-4 sm:grid-cols-[1.4fr_1fr]">
      <Browser url="nimbill.app/pay/lola" label="Lola's Kitchen pay page" className="lp-in">
        <div className="p-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-ink font-mono text-eyebrow font-semibold text-paper">
              LK
            </span>
            <span>
              <span className="block text-sm font-semibold">Lola&apos;s Kitchen</span>
              <span className="block font-mono text-eyebrow text-muted">lola@nimbill · Lagos</span>
            </span>
          </div>
          <ul className="mt-3 border-t border-line text-xs">
            {PRODUCTS.map((p, i) => (
              <li key={p.name} className="flex items-center justify-between gap-2 border-b border-line py-2">
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{p.name}</span>
                  <span className="font-mono text-eyebrow text-muted">{naira(p.price)}</span>
                </span>
                <span className="flex items-center overflow-hidden rounded-full border border-ink font-mono text-eyebrow">
                  <span className="px-1.5">−</span>
                  <span
                    key={basket[i]}
                    className={cx("min-w-5 border-x border-ink text-center tabular-nums", basket[i] > 0 && "bg-ink text-paper")}
                  >
                    {basket[i]}
                  </span>
                  <span className="px-1.5">+</span>
                </span>
              </li>
            ))}
          </ul>
          <div
            className={cx(
              "relative mt-3 overflow-hidden py-2.5 text-center text-xs font-semibold transition-colors",
              total ? "bg-ink text-paper" : "bg-line text-muted",
            )}
          >
            {paid ? "✓ Paid" : step === 4 ? "Paying…" : `Pay ${naira(total)}`}
          </div>
        </div>
      </Browser>
      <div className="lp-in flex flex-col overflow-hidden rounded-2xl border border-ink bg-paper" style={at(150)}>
        <p className="flex items-center justify-between border-b border-line px-3 py-2 font-mono text-eyebrow text-muted uppercase">
          <span>Your board · Orders</span>
          <span>Today</span>
        </p>
        <ul className="flex-1 text-xs">
          {paid && (
            <li data-active className="border-b border-line">
              <span className="lp-pop flex items-center justify-between bg-ink px-3 py-2.5 text-paper">
                <span>
                  <span className="block font-semibold">Order #31 · paid</span>
                  <span className="font-mono text-eyebrow text-paper/70">2 trays, 1 box, 1 zobo</span>
                </span>
                <span className="font-mono font-semibold">{naira(total)}</span>
              </span>
            </li>
          )}
          {[
            ["Order #30 · paid", "Gift card for Amaka", "₦20,000"],
            ["Order #29 · paid", "Typed amount: catering deposit", "₦60,000"],
          ].map(([a, b, c]) => (
            <li key={a} className="flex items-center justify-between border-b border-line px-3 py-2.5 last:border-b-0">
              <span>
                <span className="block font-semibold">{a}</span>
                <span className="font-mono text-eyebrow text-muted">{b}</span>
              </span>
              <span className="font-mono">{c}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

// ── Cheque ───────────────────────────────────────────────────────────────

function ChequeScreen() {
  return (
    <div className="relative w-full max-w-[300px]">
      <div className="absolute inset-0 translate-x-1.5 translate-y-1.5 overflow-hidden rounded-2xl border border-ink bg-paper/60" />
      <div className="lp-in relative rounded-2xl border border-ink bg-paper p-4">
        <div className="flex items-center justify-between border-b border-dashed border-edge pb-2">
          <span className="flex items-center gap-1.5">
            <LogoMark size={16} />
            <span className="text-sm font-semibold tracking-tighter">NimBill cheque</span>
          </span>
          <span className="font-mono text-eyebrow text-muted">NO. 0007</span>
        </div>
        <div className="mt-3 grid grid-cols-[1fr_auto] items-end gap-3">
          <div className="min-w-0">
            <p className="font-mono text-eyebrow text-muted uppercase">Pay to the order of</p>
            <p className="border-b border-ink pb-1 text-sm font-semibold">@ada</p>
            <p className="mt-2 font-mono text-eyebrow text-muted uppercase">Amount</p>
            <p className="text-title">
              <CoinText>500 NIM</CoinText>
            </p>
          </div>
          <FauxQr seed={11} cells={17} className="h-16 w-16" animate />
        </div>
        <svg viewBox="0 0 120 24" className="mt-2 h-6 w-32">
          <path
            d="M2 18c8-14 14-14 12-2s10-12 16-8-4 12 6 6 10-10 14-4 6 8 14 2 12-6 18-2 10 4 34-2"
            pathLength={1}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            className="lp-draw"
            style={at(700, 1400)}
          />
        </svg>
        <p className="font-mono text-eyebrow text-muted uppercase">Signed · Chidi Okeke</p>
      </div>
      <span
        className="lp-stamp absolute top-1/3 right-3 rounded-md border-[3px] border-ink bg-paper px-2 py-0.5 font-mono text-sm font-black tracking-[0.2em]"
        style={at(2600)}
      >
        CASHED ✓
      </span>
    </div>
  );
}

// ── Schedule ─────────────────────────────────────────────────────────────

function ScheduleScreen() {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun"];
  return (
    <div className="w-full max-w-[300px] overflow-hidden rounded-2xl border border-ink bg-paper">
      <div className="flex items-center justify-between border-b border-line px-3 py-2.5">
        <span>
          <span className="block text-sm font-semibold">Acme Ltd · retainer</span>
          <span className="font-mono text-eyebrow text-muted">₦250,000 · every month</span>
        </span>
        <span className="rounded-full border border-ink px-1.5 py-0.5 font-mono text-eyebrow font-semibold uppercase">On</span>
      </div>
      <ul className="grid grid-cols-3 gap-px bg-line">
        {months.map((m, i) => (
          <li key={m} className="relative bg-paper px-2 py-3 text-center">
            <span className="block font-mono text-eyebrow text-muted uppercase">{m} 1</span>
            <span
              className="lp-pop mt-1 inline-flex items-center gap-1 bg-ink px-1.5 py-0.5 font-mono text-eyebrow font-semibold text-paper"
              style={at(300 + i * 450)}
            >
              ✓ SENT
            </span>
          </li>
        ))}
      </ul>
      <p className="px-3 py-2 font-mono text-eyebrow text-muted">Next on 1 Jul · emailed to accounts@acme.co</p>
    </div>
  );
}

// ── Send by tag ──────────────────────────────────────────────────────────

function SendScreen({ active }: { active: boolean }) {
  return (
    <div className="w-full max-w-[280px] rounded-2xl border border-ink bg-paper p-4 text-xs">
      <p className="font-mono text-eyebrow text-muted uppercase">To</p>
      <p className="mt-1 rounded-xl border border-ink px-2.5 py-2 font-mono text-sm">
        <Typer text="ada@nimbill" active={active} delayMs={200} speedMs={70} />
      </p>
      <p className="lp-in mt-2 flex items-center gap-2 rounded-xl border border-line px-2.5 py-1.5" style={at(1200)}>
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-ink font-mono text-[8px] font-semibold text-paper">
          AS
        </span>
        <span className="font-semibold">Ada Studio</span>
        <span className="ml-auto font-mono text-eyebrow text-muted">✓ found</span>
      </p>
      <div className="lp-in mt-3 flex items-baseline justify-between" style={at(1500)}>
        <span className="font-mono text-eyebrow text-muted uppercase">Amount</span>
        <span className="text-title-lg">
          <Counter to={50} active={active} format={(n) => `$${n.toFixed(2)}`} delayMs={1500} ms={600} />
        </span>
      </div>
      <div className="lp-tap relative mt-3 overflow-hidden bg-ink py-2.5 text-center font-semibold text-paper" style={at(2500)}>
        Send
        <Tap delayMs={2500} />
      </div>
      <p className="lp-pop mt-2 text-center font-mono text-eyebrow font-semibold" style={at(3100)}>
        ✓ Sent to Ada Studio
      </p>
    </div>
  );
}

// ── Emails ───────────────────────────────────────────────────────────────

function EmailScreen() {
  const mails = [
    { from: "NimBill", subject: "INV-0042 was paid · ₦185,000", text: "Tunde Bello paid. Your receipt is attached.", dark: true },
    { from: "You, via NimBill", subject: "Reminder: INV-0045 is due Friday", text: "Hi Acme, a quick reminder about…" },
    { from: "NimBill", subject: "Your invoice for December is out", text: "Sent to accounts@acme.co on schedule." },
  ];
  return (
    <ul className="w-full max-w-[300px] space-y-2">
      {mails.map((m, i) => (
        <li
          key={m.subject}
          className={cx(
            "lp-in rounded-xl border p-3 shadow-[0_12px_24px_-16px_rgb(0_0_0/0.4)]",
            m.dark ? "border-ink bg-ink text-paper" : "border-line bg-paper",
          )}
          style={at(300 + (mails.length - 1 - i) * 600)}
        >
          <p className={cx("flex items-center justify-between font-mono text-eyebrow uppercase", m.dark ? "text-paper/60" : "text-muted")}>
            <span>{m.from}</span>
            <span>now</span>
          </p>
          <p className="mt-1 text-caption font-semibold">{m.subject}</p>
          <p className={cx("truncate text-caption", m.dark ? "text-paper/70" : "text-muted")}>{m.text}</p>
        </li>
      ))}
    </ul>
  );
}

// ── Goals and staking ────────────────────────────────────────────────────

function GoalScreen({ active }: { active: boolean }) {
  const bars = [18, 26, 31, 40, 46, 55, 63, 72];
  return (
    <div className="w-full max-w-[280px] space-y-3">
      <div className="rounded-xl border border-ink bg-paper p-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold">New laptop</span>
          <span className="font-mono text-muted">
            <Counter to={72} active={active} format={(n) => `${Math.round(n)}%`} ms={1400} delayMs={200} />
          </span>
        </div>
        <p className="font-mono text-eyebrow text-muted">₦1,080,000 of ₦1,500,000 · by March</p>
        <div className="mt-2 h-2 bg-line">
          <div className="lp-grow-x h-full w-[72%] bg-ink" style={at(200, 1400)} />
        </div>
      </div>
      <div className="rounded-xl border border-line bg-paper p-3">
        <p className="flex items-center justify-between text-xs">
          <span className="font-semibold">
            <CoinText>Staked 40,000 NIM</CoinText>
          </span>
          <span className="font-mono text-eyebrow text-muted">earning rewards</span>
        </p>
        <div className="mt-2 flex h-12 items-end gap-1">
          {bars.map((h, i) => (
            <span key={i} className="lp-grow-y flex-1 bg-ink" style={{ height: `${h + 28}%`, ...at(500 + i * 90) }} />
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Withdraw ─────────────────────────────────────────────────────────────

const WITHDRAW_TO: { chain: ChainId; name: string; asset: "USDC" | "USDT" }[] = [
  { chain: "polygon", name: "Polygon", asset: "USDT" },
  { chain: "ethereum", name: "Ethereum", asset: "USDC" },
  { chain: "solana", name: "Solana", asset: "USDC" },
  { chain: "base", name: "Base", asset: "USDC" },
  { chain: "tron", name: "Tron", asset: "USDT" },
];
const WITHDRAW_MS = WITHDRAW_TO.map(() => 1400);

function WithdrawScreen({ active }: { active: boolean }) {
  const i = useLoop(WITHDRAW_MS, active, 0);
  const to = WITHDRAW_TO[i];
  return (
    <div className="w-full max-w-[290px] rounded-2xl border border-ink bg-paper p-4">
      <div className="flex items-center justify-between">
        <span className="flex flex-col items-center gap-1">
          <TokenLogo asset="NIM" className="h-10 w-10" />
          <span className="font-mono text-eyebrow font-semibold">NIM</span>
        </span>
        <span className="relative mx-3 h-px flex-1 border-t border-dashed border-ink">
          {[0, 600, 1200].map((d) => (
            <span key={d} className="lp-travel absolute -top-[4px] h-[7px] w-[7px] -translate-x-1/2 bg-ink" style={at(d)} />
          ))}
        </span>
        <span key={to.chain} data-active className="flex flex-col items-center gap-1">
          <span className="lp-pop relative">
            <TokenLogo asset={to.asset} className="h-10 w-10" />
            <ChainLogo chain={to.chain} className="absolute -right-1.5 -bottom-1.5 h-5 w-5 rounded-full bg-paper" />
          </span>
          <span className="font-mono text-eyebrow font-semibold">{to.asset}</span>
        </span>
      </div>
      <p className="mt-4 flex items-center justify-between border-t border-line pt-3 text-xs">
        <span className="text-muted">To your wallet on</span>
        <span key={to.name} data-active>
          <span className="lp-in inline-block font-semibold">{to.name}</span>
        </span>
      </p>
      <div className="mt-3 flex justify-center gap-1.5">
        {WITHDRAW_TO.map((w, j) => (
          <ChainLogo key={w.chain} chain={w.chain} className="h-5 w-5" muted={j !== i} />
        ))}
      </div>
    </div>
  );
}

// ── Receipt ──────────────────────────────────────────────────────────────

function ReceiptScreen() {
  const rows = [
    ["Amount", "₦185,000"],
    ["Paid", "92,500.00 NIM"],
    ["Rate", "1 NIM = ₦2.00"],
    ["From", "NQ07 4M2C … 8T1A"],
    ["To", "NQ42 8K3M … 7Q2F"],
  ];
  return (
    <div className="relative w-full max-w-[260px]">
      <div className="rounded-2xl border border-ink bg-paper p-4">
        <p className="flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <LogoMark size={16} />
            <span className="text-sm font-semibold tracking-tighter">Receipt</span>
          </span>
          <span className="font-mono text-eyebrow text-muted">INV-0042</span>
        </p>
        <ul className="mt-3 border-t border-line text-caption">
          {rows.map(([k, v], i) => (
            <li key={k} className="lp-in flex justify-between border-b border-line py-1.5" style={at(200 + i * 160)}>
              <span className="text-muted">{k}</span>
              <span className="font-mono">
                <CoinText>{v}</CoinText>
              </span>
            </li>
          ))}
        </ul>
        <p className="lp-in mt-2 font-mono text-eyebrow underline" style={at(1100)}>
          View the transaction ↗
        </p>
      </div>
      <span
        className="lp-pop absolute -right-3 -bottom-3 flex items-center gap-1.5 bg-ink px-2.5 py-1.5 font-mono text-eyebrow font-semibold text-paper"
        style={at(1500)}
      >
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="square">
          <path d="M12 4v12M7 11l5 5 5-5M4 20h16" />
        </svg>
        PDF
      </span>
    </div>
  );
}

// ── Verification ─────────────────────────────────────────────────────────

const CHECKS = [
  ["Included in a block", "confirmed"],
  ["Pays the merchant's address", "NQ42 8K3M … 7Q2F"],
  ["Carries the invoice reference", "NimBill k7m2p9qx4z"],
  ["Amount covers the price", "92,500.00 NIM"],
  ["Sent before the price lock ran out", "4:12 left"],
  ["Payment never used before", "unique"],
];

function VerifyScreen() {
  return (
    <div className="w-full max-w-3xl overflow-hidden rounded-2xl border border-ink bg-paper">
      <div className="flex items-center justify-between border-b border-ink px-4 py-3">
        <div>
          <p className="font-mono text-eyebrow text-muted uppercase">Transaction</p>
          <p className="font-mono text-sm font-semibold">8f3c…a91e</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-ink px-2 py-0.5 font-mono text-eyebrow font-semibold">
          <span className="blink h-1.5 w-1.5 bg-ink" />
          LIVE CHECK
        </span>
      </div>
      <ul className="grid text-sm sm:grid-cols-2">
        {CHECKS.map(([check, result], i) => (
          <li
            key={check}
            className={cx("flex items-center justify-between gap-3 border-b border-line px-4 py-2.5", i % 2 === 0 && "sm:border-r")}
          >
            <span>{check}</span>
            <span className="inline-grid shrink-0 text-right font-mono text-xs">
              <span className="col-start-1 row-start-1 text-muted">checking…</span>
              <span className="lp-in col-start-1 row-start-1 bg-paper font-semibold" style={at(300 + i * 350)}>
                <CoinText>✓ {result}</CoinText>
              </span>
            </span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2 px-4 py-3">
        {["Checked on Nimiq", "Polygon · 5 confirmations", "No middleman"].map((t) => (
          <span key={t} className="rounded-full border border-line px-2 py-0.5 font-mono text-eyebrow text-muted">
            {t}
          </span>
        ))}
      </div>
    </div>
  );
}
