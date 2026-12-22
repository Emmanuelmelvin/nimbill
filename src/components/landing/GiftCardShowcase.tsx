"use client";
import { useState, type CSSProperties } from "react";
import { DesignPicker, GiftCardArt, GiftTag, GiftTile } from "@/components/GiftCardArt";
import { Badge, SegmentedControl, TextLink, cx } from "@/components/ui";
import { useInView, useLoop, useOnScreen } from "@/lib/client/motion";
import { GIFT_CARD_DESIGNS } from "@/lib/gift-card-designs";
import { Phone, Tap, Typer, at } from "./screens";

// The gift cards spotlight: a fan of cards in every design, then the three ways to use them, each
// with its own moving picture. The ways take turns on their own until the visitor picks one.

const FAN = [
  { merchant: "Studio Kibo", currency: "EUR", amount: "50", design: "midnight", last4: "M4XP" },
  { merchant: "Fade & Co.", currency: "KES", amount: "3000", design: "ocean", last4: "H9TD" },
  { merchant: "Lola's Kitchen", currency: "NGN", amount: "20000", design: "gold", last4: "7KQ2", holder: "Amaka" },
  { merchant: "Kofi's Coffee", currency: "GHS", amount: "200", design: "sunset", last4: "2PLM" },
  { merchant: "Ada Design", currency: "USD", amount: "100", design: "berry", last4: "9WQE" },
];

type WayId = "sell" | "make" | "prepaid";
const WAYS: { id: WayId; title: string; text: string; icon: string }[] = [
  {
    id: "sell",
    title: "Sell them on your page",
    text: "Add a product, tick “This is a gift card” and pick a design. Buyers can add who it's for and a short note.",
    icon: "M3 8h18v4H3zM5 12v9h14v-9M12 8v13M12 8C9 8 7 6.5 7 5a2 2 0 0 1 4 0c0 1.5 1 3 1 3zm0 0c3 0 5-1.5 5-3a2 2 0 0 0-4 0c0 1.5-1 3-1 3z",
  },
  {
    id: "make",
    title: "Make one yourself",
    text: "For a giveaway, a thank-you to a loyal customer, or to sell for cash at your counter. It works the moment it's made.",
    icon: "M4 20h4L20 8l-4-4L4 16zM14 6l4 4",
  },
  {
    id: "prepaid",
    title: "Take money in advance",
    text: "Clients you bill again and again pay up front. Each new invoice is paid from their balance first, and you both see what's left.",
    icon: "M3 7h18v12H3zM3 11h18M16 15h2",
  },
];
const WAY_MS = [8200, 7400, 9000] as const;

export function GiftCardSection() {
  const [stageRef, onScreen] = useOnScreen<HTMLDivElement>(0.3);
  const [picked, setPicked] = useState<number | null>(null);
  const auto = useLoop(WAY_MS, onScreen && picked === null, 0);
  const current = picked ?? auto;
  const way = WAYS[current];

  return (
    <section id="gift-cards" className="relative scroll-mt-16 overflow-hidden border-b border-line bg-subtle">
      {/* Soft colour behind the cards, in the gift card palette. */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="lp-glow absolute top-10 left-[8%] h-72 w-72 rounded-full bg-[#e9b213]/25 blur-3xl" />
        <div className="lp-glow absolute top-40 right-[6%] h-80 w-80 rounded-full bg-[#21bca5]/20 blur-3xl" style={at(-5000)} />
        <div className="lp-glow absolute bottom-10 left-1/3 h-80 w-80 rounded-full bg-[#7a4fc4]/15 blur-3xl" style={at(-9000)} />
      </div>

      <div className="relative mx-auto w-full max-w-6xl px-4 pt-16 pb-16 sm:px-6 sm:pt-24 sm:pb-24">
        <Head />
        <Fan />

        <div ref={stageRef} className="mt-14 grid items-start gap-6 lg:mt-20 lg:grid-cols-[0.85fr_1.15fr] lg:gap-10">
          <div role="tablist" aria-label="Ways to use gift cards" className="space-y-2">
            {WAYS.map((w, i) => {
              const on = i === current;
              return (
                <button
                  key={w.id}
                  type="button"
                  role="tab"
                  id={`gift-way-${w.id}`}
                  aria-selected={on}
                  aria-controls="gift-way-panel"
                  onClick={() => setPicked(i)}
                  data-active={(on && picked === null && onScreen) || undefined}
                  className={cx(
                    "group relative block w-full overflow-hidden rounded-2xl border p-5 text-left transition-colors duration-300",
                    on ? "border-ink bg-paper" : "border-transparent hover:border-line hover:bg-paper/60",
                  )}
                >
                  <span className="flex items-start gap-4">
                    <span
                      aria-hidden
                      className={cx(
                        "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors",
                        on ? "border-ink bg-ink text-paper" : "border-ink/30 text-ink",
                      )}
                    >
                      <svg
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="square"
                      >
                        <path d={w.icon} />
                      </svg>
                    </span>
                    <span className="min-w-0">
                      <span className="block text-lg font-semibold tracking-tight">{w.title}</span>
                      <span
                        className={cx(
                          "block text-sm text-muted transition-[opacity,max-height,color]",
                          on ? "mt-1 max-h-40 opacity-100" : "max-h-0 opacity-0 lg:mt-1 lg:max-h-40 lg:opacity-100",
                        )}
                      >
                        {w.text}
                      </span>
                    </span>
                  </span>
                  {/* How long until the next one, while they take turns on their own. */}
                  {on && picked === null && (
                    <span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 bg-line">
                      <span key={current} className="lp-grow-x lp-linear absolute inset-0 bg-ink" style={at(0, WAY_MS[current])} />
                    </span>
                  )}
                </button>
              );
            })}
            <ul className="flex flex-wrap gap-2 pt-4">
              {["Never expires", "Value fixed in your currency", "Spend it all or bit by bit", "NimBill never holds the money"].map((t) => (
                <li key={t} className="rounded-full border border-line bg-paper px-2 py-1 font-mono text-eyebrow text-muted">
                  {t}
                </li>
              ))}
            </ul>
            <p className="flex flex-wrap gap-x-5 gap-y-1 pt-2 text-sm">
              <TextLink href="/blog/gift-cards" muted>
                Read the announcement →
              </TextLink>
              <TextLink href="/g" muted>
                Check a gift card →
              </TextLink>
            </p>
          </div>

          <div
            id="gift-way-panel"
            role="tabpanel"
            aria-labelledby={`gift-way-${way.id}`}
            className="relative flex min-h-[600px] items-center justify-center rounded-2xl border border-line bg-paper/70 p-4 backdrop-blur-sm sm:p-8"
          >
            {/* Keyed, so each way's picture starts from the beginning when it comes up. */}
            <div key={way.id} data-active={onScreen || undefined} className="w-full">
              {way.id === "sell" && <SellPanel active={onScreen} />}
              {way.id === "make" && <MakePanel active={onScreen} />}
              {way.id === "prepaid" && <PrepaidPanel active={onScreen} />}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Head() {
  const [ref, inView] = useInView<HTMLDivElement>(0.3);
  return (
    <div ref={ref} data-in={inView || undefined} className="reveal mx-auto max-w-2xl text-center">
      <p className="inline-flex items-center gap-2">
        <Badge variant="solid">New</Badge>
        <span className="font-mono text-eyebrow text-muted uppercase">Gift cards &amp; prepaid balances</span>
      </p>
      <h2 className="mt-5 text-4xl leading-[1.02] font-medium tracking-[-0.045em] sm:text-6xl">Gift cards for every small business.</h2>
      <p className="mx-auto mt-5 max-w-xl text-muted sm:text-lg">
        The salon, the designer you hire every month, the little online store. Sell your own gift cards, give them away, or take money in
        advance from regular clients, from the same page you already get paid on.
      </p>
    </div>
  );
}

/** Five cards stacked in a pile that fan out once they scroll into view. Hover lifts one. */
function Fan() {
  const [ref, inView] = useInView<HTMLDivElement>(0.35);
  return (
    <div ref={ref} data-in={inView || undefined} className="relative mx-auto mt-12 h-[230px] max-w-4xl sm:mt-16 sm:h-[300px]">
      {FAN.map((c, i) => {
        const offset = i - 2;
        return (
          <div
            key={c.design}
            className="lp-fan-card absolute top-6 left-1/2 w-[min(58vw,280px)]"
            style={
              {
                "--x": `calc(${offset} * min(15vw, 165px))`,
                "--r": `${offset * 7}deg`,
                "--y": `${Math.abs(offset) * 16}px`,
                "--d": `${Math.abs(offset) * 90}ms`,
                zIndex: 10 - Math.abs(offset),
              } as CSSProperties
            }
          >
            <div className="relative">
              <GiftCardArt
                kind="gift_card"
                merchantName={c.merchant}
                currency={c.currency}
                amount={c.amount}
                balance={c.amount}
                last4={c.last4}
                holder={c.holder}
                design={c.design}
                stacked={false}
              />
              <span aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-[18px]">
                <span
                  className="lp-shine absolute inset-y-0 w-1/2 bg-linear-to-r from-transparent via-white/35 to-transparent"
                  style={at(i * 600)}
                />
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** A visitor buys a gift card from Lola's page, for a friend, with a note. */
function SellPanel({ active }: { active: boolean }) {
  return (
    <Phone
      label="Buying a ₦20,000 gift card from Lola's Kitchen for Amaka, with a birthday note, and the card that arrives."
      className="scale-[0.92] sm:scale-100"
    >
      <div className="h-full">
        <div className="flex items-center gap-2.5 border-b border-line px-4 pt-1 pb-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-ink font-mono text-xs font-semibold text-paper">
            LK
          </span>
          <span>
            <span className="block text-[14px] font-semibold">Lola&apos;s Kitchen</span>
            <span className="block font-mono text-eyebrow text-muted">lola@nimbill</span>
          </span>
        </div>
        <ul className="space-y-2 px-4 pt-3 text-caption">
          {[
            { name: "Party jollof tray", price: "₦15,000", gift: false },
            { name: "Gift card", price: "₦20,000", gift: true },
            { name: "Small chops box", price: "₦8,500", gift: false },
          ].map((p, i) => (
            <li
              key={p.name}
              className={cx("lp-in flex items-center gap-3 rounded-xl border p-2", p.gift ? "border-ink" : "border-line")}
              style={at(i * 120)}
            >
              {p.gift ? (
                <GiftTile design="gold" className="w-11" />
              ) : (
                <span className="flex h-11 w-11 items-center justify-center bg-subtle font-mono text-eyebrow text-muted">FOOD</span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{p.name}</span>
                <span className="font-mono text-eyebrow text-muted">{p.price}</span>
              </span>
              <span
                className={cx(
                  "relative overflow-hidden rounded-full border border-ink px-2.5 py-1 text-caption font-semibold",
                  p.gift && "lp-tap",
                )}
                style={at(900)}
              >
                Buy
                {p.gift && <Tap delayMs={900} />}
              </span>
            </li>
          ))}
        </ul>

        {/* The checkout sheet. */}
        <div
          className="lp-in absolute inset-x-0 bottom-0 border-t border-ink bg-paper px-4 pt-4 pb-6 shadow-[0_-20px_40px_-20px_rgb(0_0_0/0.35)]"
          style={at(1400)}
        >
          <p className="flex items-center justify-between text-label font-semibold">
            <span>Gift card</span>
            <span>₦20,000</span>
          </p>
          <p className="mt-3 font-mono text-eyebrow text-muted uppercase">Who is it for?</p>
          <p className="mt-1 rounded-xl border border-ink px-2.5 py-2 text-caption font-semibold">
            <Typer text="Amaka" active={active} delayMs={1900} />
          </p>
          <p className="mt-2.5 font-mono text-eyebrow text-muted uppercase">A short note</p>
          <p className="mt-1 min-h-[34px] rounded-xl border border-line px-2.5 py-2 text-caption">
            <Typer text="Happy birthday! Dinner's on me." active={active} delayMs={2500} speedMs={38} />
          </p>
          <div
            className="lp-tap relative mt-3 overflow-hidden bg-ink py-3 text-center text-label font-semibold text-paper"
            style={at(4200)}
          >
            Pay ₦20,000
            <Tap delayMs={4200} />
          </div>
        </div>

        {/* What arrives. */}
        <div className="lp-in absolute inset-0 flex flex-col justify-center bg-paper px-3" style={at(4900)}>
          <p className="text-center font-mono text-eyebrow text-muted uppercase">Sent to Amaka</p>
          <div className="lp-pop" style={at(5100)}>
            <GiftCardArt
              kind="gift_card"
              merchantName="Lola's Kitchen"
              currency="NGN"
              amount="20000"
              balance="20000"
              last4="7KQ2"
              holder="Amaka"
              design="gold"
              size="sm"
              stacked
            />
          </div>
          <div className="lp-in -mt-2" style={at(5600)}>
            <GiftTag to="Amaka" message="Happy birthday! Dinner's on me." from="Tobi" />
          </div>
        </div>
      </div>
    </Phone>
  );
}

const AMOUNTS = [
  { value: "25", label: "€25" },
  { value: "50", label: "€50" },
  { value: "100", label: "€100" },
] as const;
// The designs take turns on the card until the visitor picks one.
const DESIGN_MS = GIFT_CARD_DESIGNS.map(() => 1300);

/** Try it: pick a design and an amount and watch the card change. */
function MakePanel({ active }: { active: boolean }) {
  const [touched, setTouched] = useState(false);
  const [design, setDesign] = useState<string>("gold");
  const [amount, setAmount] = useState<(typeof AMOUNTS)[number]["value"]>("50");
  const cycling = useLoop(DESIGN_MS, active && !touched, 0);
  const shown = touched ? design : GIFT_CARD_DESIGNS[cycling].id;

  return (
    <div className="mx-auto w-full max-w-md">
      <p className="text-center font-mono text-eyebrow text-muted uppercase">Try it · pick a design</p>
      <div className="lp-pop" style={at(0)}>
        <GiftCardArt
          kind="gift_card"
          merchantName="Studio Kibo"
          currency="EUR"
          amount={amount}
          balance={amount}
          code="GIFT-8F2K-M4XP"
          holder="Sam"
          design={shown}
        />
      </div>
      <div className="lp-in mt-2 space-y-5" style={at(200)}>
        <DesignPicker
          name="landing-gift-design"
          value={shown}
          onChange={(id) => {
            setTouched(true);
            setDesign(id);
          }}
        />
        <div>
          <p className="text-sm font-semibold">Worth</p>
          <div className="mt-2">
            <SegmentedControl
              kind="radio"
              label="Gift card amount"
              options={AMOUNTS}
              value={amount}
              onChange={(v) => {
                setTouched(true);
                setAmount(v);
              }}
              block
            />
          </div>
        </div>
        <p className="text-sm text-muted">It works the moment it&apos;s made. Share the code or the link, or print it for your counter.</p>
      </div>
    </div>
  );
}

// Prepaid: four invoices come out of the balance until it runs out. Then it starts over.
const PREPAID_MS = [1500, 1600, 1600, 1600, 2600] as const;
const PREPAID_ROWS = [
  { label: "INV-0051 · Website updates", amount: "−$300", balance: 1200 },
  { label: "INV-0052 · Monthly retainer", amount: "−$300", balance: 900 },
  { label: "INV-0053 · Ad design", amount: "−$300", balance: 600 },
  { label: "INV-0054 · $750, $150 left to pay", amount: "−$600", balance: 0 },
];

function PrepaidPanel({ active }: { active: boolean }) {
  const step = useLoop(PREPAID_MS, active);
  const shown = PREPAID_ROWS.slice(0, step);
  const balance = step === 0 ? 1500 : PREPAID_ROWS[step - 1].balance;
  return (
    <div className="mx-auto w-full max-w-md">
      <div className="relative">
        <GiftCardArt
          kind="prepaid"
          merchantName="Ada Design"
          currency="USD"
          amount="1500"
          balance={String(balance)}
          last4="2RWB"
          holder="Acme Ltd"
        />
        {step > 0 && (
          <span key={step} data-active className="pointer-events-none absolute top-4 -right-1 z-20 sm:-right-4">
            <span
              className={cx("lp-pop block rounded-full border px-2 py-1 font-mono text-xs font-semibold", "border-ink bg-ink text-paper")}
            >
              {PREPAID_ROWS[step - 1].amount}
            </span>
          </span>
        )}
      </div>
      <div className="overflow-hidden rounded-2xl border border-line bg-paper">
        <p className="flex items-center justify-between border-b border-line px-4 py-2.5 font-mono text-eyebrow text-muted uppercase">
          <span>Paid from the balance</span>
          <span className="tabular-nums">Left: ${balance.toLocaleString("en-US")}</span>
        </p>
        <ul className="min-h-[176px]">
          {shown.length === 0 && <li className="px-4 py-3 text-sm text-muted">Acme Ltd paid $1,500 up front.</li>}
          {shown.map((r) => (
            <li key={r.label} data-active className="border-b border-line last:border-b-0">
              <span className="lp-in flex items-center justify-between px-4 py-3 text-sm">
                <span className="flex items-center gap-2">
                  <span className="h-2 w-2 shrink-0 bg-ink" />
                  {r.label}
                </span>
                <span className="font-mono font-semibold tabular-nums">{r.amount}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-4 text-sm text-muted">
        Every new invoice for Acme Ltd in dollars, recurring ones too, is paid from the balance first. Their email says what came off and
        what is left to pay.
      </p>
    </div>
  );
}
