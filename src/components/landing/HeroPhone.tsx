"use client";
import { GiftCardArt } from "@/components/GiftCardArt";
import { CoinText, cx } from "@/components/ui";
import { useLoop, useOnScreen } from "@/lib/client/motion";
import { AppBar, Chip, Counter, FauxQr, MiniTabBar, Phone, Screen, Tap, Typer, at } from "./screens";

// The hero's phone plays the whole job on a loop: the home screen, making an invoice, sharing it,
// the client paying, and the payment being checked. Each entry is how long that screen stays.
const HERO_MS = [3800, 4600, 3400, 3900, 4400] as const;
const naira = (n: number) => `₦${Math.round(n).toLocaleString("en-US")}`;
/** The price lock ticking down from 5:00, `n` seconds in. */
const lockLeft = (n: number) => {
  const left = 300 - Math.floor(n);
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
};

const LINES = [
  { name: "Logo design", amount: "₦120,000" },
  { name: "Brand guidelines", amount: "₦45,000" },
  { name: "Social media kit", amount: "₦20,000" },
];

/** What the chip beside the phone says on each screen. */
const CHIPS: { title: string; text: string }[] = [
  { title: "Goal: Laptop fund", text: "72% of the way there" },
  { title: "19 currencies", text: "Naira, Cedi, Shilling, Euro…" },
  { title: "Shared on WhatsApp", text: "No account needed to pay" },
  { title: "Price locked for 5 min", text: "Live rate, rounded up for you" },
  { title: "Paid · ₦185,000", text: "Checked on the blockchain" },
];

export function HeroPhone() {
  const [ref, onScreen] = useOnScreen<HTMLDivElement>(0.2);
  const step = useLoop(HERO_MS, onScreen);
  const chip = CHIPS[step];

  return (
    <div ref={ref} className="relative mx-auto w-full max-w-[460px]">
      <Phone label="The NimBill app: a home screen with this month's earnings, then an invoice being made, shared, paid and checked on the blockchain.">
        <Screen index={0} current={step}>
          <HomeScreen active={step === 0} />
        </Screen>
        <Screen index={1} current={step}>
          <NewInvoiceScreen active={step === 1} />
        </Screen>
        <Screen index={2} current={step}>
          <ShareScreen active={step === 2} />
        </Screen>
        <Screen index={3} current={step}>
          <PayScreen active={step === 3} />
        </Screen>
        <Screen index={4} current={step}>
          <PaidScreen />
        </Screen>
      </Phone>

      {/* Progress dots under the phone, drawn for the dark hero it sits in. */}
      <div aria-hidden className="mt-5 flex justify-center gap-1.5">
        {HERO_MS.map((ms, i) => (
          <span
            key={i}
            data-active={i === step || undefined}
            className={cx("relative h-1 overflow-hidden bg-paper/20", i === step ? "w-8" : "w-3")}
          >
            <span className="lp-grow-x lp-linear absolute inset-0 bg-paper" style={at(0, ms)} />
          </span>
        ))}
      </div>

      {/* Notification-style chips around the phone. Re-keyed so each change pops in. */}
      <div className="pointer-events-none absolute top-16 -left-2 sm:-left-10" data-active>
        <Chip key={step} className="lp-pop max-w-[190px]">
          <p className="font-semibold">{chip.title}</p>
          <p className="text-muted">{chip.text}</p>
        </Chip>
      </div>

      <div className="pointer-events-none absolute top-[44%] -right-1 sm:-right-12" data-active={step === 4 || undefined}>
        <Chip dark className="lp-pop font-mono font-semibold" style={at(500)}>
          +₦185,000
        </Chip>
      </div>

      <div
        aria-hidden
        className="lp-float pointer-events-none absolute -right-3 bottom-6 w-[118px] sm:-right-16 sm:bottom-24 sm:w-[170px]"
        style={at(800)}
      >
        <p className="mb-1.5 inline-block rounded-full border border-ink bg-paper px-1.5 py-0.5 font-mono text-eyebrow font-semibold text-ink uppercase">
          New · Gift cards
        </p>
        <div className="rotate-6">
          <GiftCardArt
            kind="gift_card"
            merchantName="Lola's Kitchen"
            currency="NGN"
            amount="20000"
            balance="20000"
            last4="7KQ2"
            design="gold"
            size="sm"
          />
        </div>
      </div>
    </div>
  );
}

function HomeScreen({ active }: { active: boolean }) {
  // A rising month, drawn as a line.
  const points = [6, 14, 11, 22, 19, 30, 27, 38, 35, 46, 52, 60];
  const d = points.map((y, i) => `${i === 0 ? "M" : "L"}${(i * 100) / (points.length - 1)} ${64 - y}`).join(" ");
  return (
    <>
      <AppBar />
      <div className="space-y-3 px-4 pt-3">
        <p
          className="lp-in flex items-center justify-between rounded-xl border border-line px-2.5 py-1.5 font-mono text-eyebrow"
          style={at(0)}
        >
          <span>chidi@nimbill</span>
          <span className="text-muted">Copy link</span>
        </p>
        <div className="lp-in bg-ink p-3.5 text-paper" style={at(120)}>
          <p className="font-mono text-eyebrow text-paper/60 uppercase">Earned in December</p>
          <p className="mt-1 text-[26px] leading-none font-semibold tracking-tight">
            <Counter to={1240500} active={active} format={naira} delayMs={200} />
          </p>
          <svg viewBox="0 0 100 64" preserveAspectRatio="none" className="mt-2 h-14 w-full overflow-visible">
            <path d={`${d} L100 64 L0 64 Z`} className="lp-fade fill-paper/10" style={at(1100)} />
            <path
              d={d}
              pathLength={1}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              vectorEffect="non-scaling-stroke"
              className="lp-draw"
              style={at(250, 1400)}
            />
          </svg>
          <p className="mt-1 font-mono text-eyebrow text-paper/60">12 invoices paid</p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {[
            ["Outstanding", "₦310,000", "3 invoices"],
            ["Overdue", "₦45,000", "1 invoice"],
          ].map(([label, value, sub], i) => (
            <div key={label} className="lp-in rounded-xl border border-line p-2.5" style={at(450 + i * 120)}>
              <p className="font-mono text-[8.5px] tracking-wider text-muted uppercase">{label}</p>
              <p className="mt-0.5 text-[15px] font-semibold">{value}</p>
              <p className="text-caption text-muted">{sub}</p>
            </div>
          ))}
        </div>
        <div className="lp-in rounded-xl border border-line p-2.5" style={at(700)}>
          <div className="flex items-center justify-between text-caption">
            <span className="font-semibold">Laptop fund</span>
            <span className="font-mono text-muted">72%</span>
          </div>
          <div className="mt-1.5 h-1.5 bg-line">
            <div className="lp-grow-x h-full w-[72%] bg-ink" style={at(900)} />
          </div>
        </div>
      </div>
      <MiniTabBar on={0} />
    </>
  );
}

function NewInvoiceScreen({ active }: { active: boolean }) {
  return (
    <>
      <AppBar back title="New invoice" />
      <div className="space-y-3 px-4 pt-3 text-caption">
        <div>
          <p className="font-mono text-eyebrow text-muted uppercase">Bill to</p>
          <p className="mt-1 rounded-xl border border-ink px-2.5 py-2 font-semibold">
            <Typer text="Tunde Bello" active={active} delayMs={200} />
          </p>
        </div>
        <div className="flex gap-2">
          <p className="lp-in flex-1 rounded-xl border border-line px-2.5 py-1.5" style={at(500)}>
            <span className="block font-mono text-[8.5px] tracking-wider text-muted uppercase">Currency</span>₦ NGN
          </p>
          <p className="lp-in flex-1 rounded-xl border border-line px-2.5 py-1.5" style={at(600)}>
            <span className="block font-mono text-[8.5px] tracking-wider text-muted uppercase">Due</span>12 Dec
          </p>
        </div>
        <ul className="border-t border-line">
          {LINES.map((l, i) => (
            <li key={l.name} className="lp-in flex justify-between border-b border-line py-2" style={at(900 + i * 380)}>
              <span>{l.name}</span>
              <span className="font-mono tabular-nums">{l.amount}</span>
            </li>
          ))}
        </ul>
        <div className="lp-in flex items-baseline justify-between" style={at(2100)}>
          <span className="font-mono text-eyebrow text-muted uppercase">Total</span>
          <span className="text-title">
            <Counter to={185000} active={active} format={naira} delayMs={2100} ms={700} />
          </span>
        </div>
        <div
          className="lp-in flex items-center justify-between rounded-xl border border-line bg-subtle px-2.5 py-1.5 text-caption"
          style={at(2400)}
        >
          <span>Repeat every month</span>
          <span className="relative h-4 w-7 rounded-full border border-ink bg-ink">
            <span className="absolute top-0.5 right-0.5 h-2.5 w-2.5 bg-paper" />
          </span>
        </div>
      </div>
      <div className="absolute inset-x-4 bottom-5">
        <div className="lp-tap relative overflow-hidden bg-ink py-3 text-center text-label font-semibold text-paper" style={at(3500)}>
          Create invoice →
          <Tap delayMs={3500} />
        </div>
      </div>
    </>
  );
}

function ShareScreen({ active }: { active: boolean }) {
  return (
    <>
      <AppBar back title="INV-0042" />
      <div className="flex flex-col items-center px-4 pt-4 text-center">
        <p className="lp-pop inline-flex items-center gap-1.5 rounded-full border border-ink px-2 py-0.5 font-mono text-eyebrow font-semibold uppercase">
          ✓ Ready to share
        </p>
        <div className="mt-4 rounded-xl border border-ink p-3" data-active={active || undefined}>
          <FauxQr seed={42} className="h-32 w-32" animate />
        </div>
        <p
          className="lp-in mt-3 w-full truncate rounded-xl border border-line bg-subtle px-2 py-1.5 font-mono text-eyebrow"
          style={at(700)}
        >
          nimbill.app/i/k7m2p9qx4z
        </p>
        <p className="lp-in mt-1.5 w-full rounded-xl border border-ink px-2 py-1.5 font-mono text-eyebrow font-semibold" style={at(850)}>
          NMN-K7M2P-9QX4Z
        </p>
        <div className="mt-3 grid w-full grid-cols-3 gap-1.5 text-caption font-semibold">
          {["WhatsApp", "Copy link", "Email"].map((t, i) => (
            <span
              key={t}
              className={cx("lp-in relative overflow-hidden rounded-xl border border-ink py-2", i === 0 && "lp-tap")}
              style={at(1000 + i * 100)}
            >
              {t}
              {i === 0 && <Tap delayMs={2200} />}
            </span>
          ))}
        </div>
      </div>
      <div className="absolute inset-x-4 bottom-5 flex justify-center">
        <span className="lp-pop bg-ink px-3 py-1.5 text-caption font-semibold text-paper" style={at(2450)}>
          Sent to Tunde on WhatsApp
        </span>
      </div>
    </>
  );
}

function PayScreen({ active }: { active: boolean }) {
  const options = [
    { name: "Nimiq Pay", sub: "92,500.00 NIM" },
    { name: "USDT", sub: "151.02 USDT" },
    { name: "Another wallet", sub: "BTC, ETH, SOL, USDC +7" },
  ];
  return (
    <>
      <div className="flex h-12 items-center justify-center border-b border-line font-mono text-eyebrow text-muted uppercase">
        Invoice from Chidi Okeke
      </div>
      <div className="px-4 pt-4">
        <p className="font-mono text-eyebrow text-muted uppercase">You pay</p>
        <p className="text-[30px] leading-tight font-semibold tracking-tight">₦185,000</p>
        <p className="lp-in flex items-center justify-between font-mono text-eyebrow text-muted" style={at(150)}>
          <span>
            <CoinText>≈ 92,500.00 NIM</CoinText>
          </span>
          <span className="rounded-md border border-line px-1.5 tabular-nums">
            <Counter to={4} active={active} format={lockLeft} ms={3800} />
          </span>
        </p>
        <ul className="mt-4 space-y-1.5 text-caption">
          {options.map((o, i) => (
            <li
              key={o.name}
              className={cx(
                "lp-in flex items-center justify-between rounded-xl border px-3 py-2.5",
                i === 0 ? "border-ink" : "border-line",
              )}
              style={at(300 + i * 120)}
            >
              <span>
                <span className="block font-semibold">{o.name}</span>
                <span className="font-mono text-eyebrow text-muted">
                  <CoinText>{o.sub}</CoinText>
                </span>
              </span>
              <span className={cx("flex h-4 w-4 items-center justify-center rounded-md border", i === 0 ? "border-ink" : "border-line")}>
                {i === 0 && <span className="lp-pop h-2 w-2 bg-ink" style={at(1200)} />}
              </span>
            </li>
          ))}
        </ul>
        <p className="lp-in mt-3 text-center text-caption text-muted" style={at(800)}>
          Goes straight to Chidi&apos;s wallet. No account needed.
        </p>
      </div>
      <div className="absolute inset-x-4 bottom-5">
        <div className="lp-tap relative overflow-hidden bg-ink py-3 text-center text-label font-semibold text-paper" style={at(2800)}>
          <CoinText>Pay 92,500 NIM</CoinText>
          <Tap delayMs={2800} />
        </div>
      </div>
    </>
  );
}

function PaidScreen() {
  const checks = ["In a block on Nimiq", "Paid to Chidi's address", "Right amount, on time", "Never used before"];
  return (
    <>
      <AppBar back title="INV-0042" />
      <div className="flex flex-col items-center px-4 pt-6 text-center">
        <svg viewBox="0 0 48 48" className="h-16 w-16">
          <rect
            x="2"
            y="2"
            width="44"
            height="44"
            pathLength={1}
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            className="lp-draw"
            style={at(0, 700)}
          />
          <path
            d="M14 25l7 7 14-15"
            pathLength={1}
            fill="none"
            stroke="currentColor"
            strokeWidth="3.5"
            strokeLinecap="square"
            className="lp-draw"
            style={at(550, 500)}
          />
        </svg>
        <p className="lp-in mt-3 text-[24px] leading-none font-semibold tracking-tight" style={at(700)}>
          Paid
        </p>
        <p className="lp-in mt-1 text-caption text-muted" style={at(800)}>
          ₦185,000 from Tunde Bello
        </p>
        <ul className="mt-4 w-full border-t border-line text-left text-[11.5px]">
          {checks.map((c, i) => (
            <li key={c} className="lp-in flex items-center justify-between border-b border-line py-2" style={at(1100 + i * 260)}>
              <span>{c}</span>
              <span className="font-mono font-semibold">✓</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="absolute inset-x-4 bottom-5 space-y-1.5">
        <div className="lp-in rounded-xl border border-ink py-2.5 text-center text-caption font-semibold" style={at(2300)}>
          Download receipt (PDF)
        </div>
        <p className="lp-in text-center font-mono text-[9.5px] text-muted" style={at(2450)}>
          Rate, addresses and the transaction, for your accountant
        </p>
      </div>
      <span
        className="lp-stamp absolute top-[36%] right-5 rounded-md border-[3px] border-ink bg-paper px-2 py-0.5 font-mono text-lg font-black tracking-[0.2em]"
        style={at(900)}
      >
        PAID
      </span>
    </>
  );
}
