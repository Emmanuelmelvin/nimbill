"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { PayByNumber } from "@/components/PayByNumber";
import { useForceLight } from "@/components/Theme";
import {
  Alert,
  Button,
  CoinText,
  Eyebrow,
  LinkButton,
  Loader,
  LogoMark,
  OpenInNimiqPay,
  TextLink,
  buttonStyles,
  coinText,
  cx,
  withCoins,
} from "@/components/ui";
import { api, type PublicInvoice } from "@/lib/client/api";
import { useInView, useReducedMotion } from "@/lib/client/motion";
import { useNimiq } from "@/lib/client/nimiq";
import { useSignIn } from "@/lib/client/session";
import { CURRENCIES } from "@/lib/currencies";
import { SiteFooter } from "@/components/site/SiteFooter";
import { AgentSection } from "./AgentSection";
import { AnyChainVisualizer, SupportedCoinsMarquee } from "./AnyChainShowcase";
import { FeatureGrid } from "./FeatureGrid";
import { FlowLanes } from "./FlowLanes";
import { GiftCardSection } from "./GiftCardShowcase";
import { HeroPhone } from "./HeroPhone";
import { Reveal, StepHeading, Tile, delay, useLiveNumbers, type TileFace } from "./parts";

/**
 * The signed-out home page. The layout takes after poster-style product pages: a dark top with a
 * large headline beside the app, then a few sections that are mostly one big two-line heading and
 * one picture, so the page reads at a glance. It still shows the product rather than describing it.
 */
export function Landing() {
  // The landing page lives at "/", like the signed-in home, but always shows the light theme.
  useForceLight();
  return (
    <div className="bleed" data-theme="light">
      <Nav />
      <Hero />
      <CurrencySection />
      <HowSection />
      <GiftCardSection />
      <FeaturesSection />
      <AnyChainSection />
      <AgentSection />
      <PromiseSection />
      <PaySection />
      <FinalCall />
      <SiteFooter />
    </div>
  );
}

function Container({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("mx-auto w-full max-w-6xl px-4 sm:px-6", className)}>{children}</div>;
}

type NavItem = { href: string; label: string; text: string };

/** Everything worth a visit, grouped for the menu. The first few also sit in the bar on wide screens. */
const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: "Product",
    items: [
      { href: "#how", label: "How it works", text: "From one link to paid, checked on the blockchain." },
      { href: "#gift-cards", label: "Gift cards", text: "Sell gift cards and take money in advance from regular clients." },
      { href: "#features", label: "Features", text: "Pay links, cheques, schedules, goals, withdrawals and receipts." },
      { href: "#any-chain", label: "Pay from any chain", text: "Clients pay with USDT, USDC, BTC, ETH, SOL and more." },
      { href: "/pay", label: "Pay an invoice", text: "Got a Nimbill number? Pay it from any wallet." },
      { href: "/g", label: "Check a gift card", text: "See what's left on a gift card and where to spend it." },
      { href: "/stats", label: "Payments & stats", text: "Every payment, linked to its blockchain transaction." },
      { href: "/blog", label: "Blog", text: "New features, guides and deep dives from NimBill." },
    ],
  },
  {
    title: "Developers",
    items: [
      { href: "/docs", label: "Developer docs", text: "Plain HTTP and JSON. No API key, verified on-chain." },
      { href: "/ai", label: "AI assistants", text: "Set up ChatGPT, Claude, Cursor or Grok to pay with NimBill." },
      { href: "/mcp", label: "MCP server", text: "An agent wallet for Claude and other MCP clients." },
    ],
  },
];

/** Shown inline in the bar from md up; the menu always has everything. */
const BAR_LINKS = [
  { href: "#how", label: "How it works" },
  { href: "#gift-cards", label: "Gift cards" },
  { href: "/pay", label: "Pay an invoice" },
  { href: "/docs", label: "Docs" },
];

function NavLink({ href, className, children, onClick }: { href: string; className?: string; children: ReactNode; onClick?: () => void }) {
  // In-page anchors stay plain <a> so the browser scrolls; routes use Link.
  return href.startsWith("#") ? (
    <a href={href} className={className} onClick={onClick}>
      {children}
    </a>
  ) : (
    <Link href={href} className={className} onClick={onClick}>
      {children}
    </Link>
  );
}

/** The live count in the bar, linking to every payment. Hidden until it loads. */
function PaidCount() {
  const numbers = useLiveNumbers();
  if (!numbers?.paid) return null;
  return (
    <Link href="/stats" className="hidden items-center gap-2 px-3 py-2 text-sm whitespace-nowrap text-paper/70 hover:text-paper lg:flex">
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-paper" />
      <span>
        <strong className="font-medium text-paper tabular-nums">{numbers.paid.toLocaleString("en-US")}</strong> payments verified
      </span>
    </Link>
  );
}

function Nav() {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const root = useRef<HTMLElement>(null);
  const close = () => setOpen(false);

  // Escape or a tap outside the header closes the menu.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  return (
    <header ref={root} className="on-ink no-print sticky top-0 z-30 border-b border-paper/10 bg-ink/90 text-paper backdrop-blur-md">
      <Container className="flex h-16 items-center justify-between gap-2">
        <Link href="/" className="flex shrink-0 items-center gap-2" aria-label="NimBill home" onClick={close}>
          {/* The mark's "N" is drawn in paper colour, so it sits on a white tile here. */}
          <span className="inline-flex rounded-md bg-paper p-0.5 text-ink">
            <LogoMark size={24} />
          </span>
          <span className="text-title">NimBill</span>
        </Link>
        <nav aria-label="Page" className="flex min-w-0 items-center gap-1 sm:gap-2">
          {BAR_LINKS.map((l) => (
            <NavLink
              key={l.href}
              href={l.href}
              className="hidden px-3 py-2 text-sm whitespace-nowrap text-paper/70 transition-colors hover:text-paper md:block"
            >
              {l.label}
            </NavLink>
          ))}
          <PaidCount />
          <a href="#start" onClick={close} className={buttonStyles({ variant: "inverse", size: "sm", className: "whitespace-nowrap" })}>
            Get started
          </a>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={menuId}
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((o) => !o)}
            className={cx(
              "flex h-9 shrink-0 items-center gap-2 rounded-full border px-2.5 font-mono text-eyebrow uppercase transition-colors",
              open ? "border-paper bg-paper text-ink" : "border-paper/30 text-paper hover:border-paper hover:bg-paper/10",
            )}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="square"
              aria-hidden
            >
              {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
            <span className="hidden sm:inline">{open ? "Close" : "Menu"}</span>
          </button>
        </nav>
      </Container>

      {open && (
        <>
          {/* Dims the page under the menu; tapping it closes the menu (via the pointerdown listener). */}
          <div aria-hidden className="fixed inset-x-0 top-16 bottom-0 -z-10 bg-ink/50" />
          <div
            id={menuId}
            className="menu-in absolute inset-x-0 top-full max-h-[calc(100dvh-4rem)] overflow-y-auto border-b border-paper/15 bg-ink"
          >
            <Container className="grid gap-8 py-6 sm:grid-cols-2 sm:py-8">
              {NAV_GROUPS.map((g) => (
                <div key={g.title}>
                  <p className="font-mono text-eyebrow text-paper/60 uppercase">{g.title}</p>
                  <ul className="mt-3 border-t border-paper/10">
                    {g.items.map((item) => (
                      <li key={item.href} className="border-b border-paper/10">
                        <NavLink href={item.href} onClick={close} className="group flex items-center justify-between gap-4 py-3">
                          <span className="min-w-0">
                            <span className="block text-title-sm">{item.label}</span>
                            <span className="mt-0.5 block text-sm text-paper/60">
                              <CoinText>{item.text}</CoinText>
                            </span>
                          </span>
                          <span
                            aria-hidden
                            className="shrink-0 text-paper/60 transition-transform group-hover:translate-x-1 group-hover:text-paper"
                          >
                            →
                          </span>
                        </NavLink>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </Container>
          </div>
        </>
      )}
    </header>
  );
}

/** A heading whose words slide up one after another. */
function Words({ text, start = 0 }: { text: string; start?: number }) {
  return (
    <>
      {text.split(" ").map((word, i) => (
        // The space sits between the clipping boxes: inside one, the browser would drop it.
        <Fragment key={i}>
          {i > 0 && " "}
          <span className="inline-block overflow-hidden pb-[0.08em] align-bottom">
            <span className="word-in inline-block" style={delay(start + i * 70)}>
              {coinText(word)}
            </span>
          </span>
        </Fragment>
      ))}
    </>
  );
}

// The badges in the hero's currency stack, in order. Four, so the stack fits on the line after
// "currency." at every width instead of splitting the headline; "+N" counts the rest.
const STACK_CODES = ["NGN", "USD", "EUR", "GHS"] as const;
// Fill styles taking turns, so overlapping neighbours stay easy to tell apart in black and white.
const STACK_TONES = ["bg-paper text-ink", "bg-ink text-paper", "bg-ink-soft text-paper"];
/** One glyph per badge: GH₵ → ₵, so it fits a circle. */
const glyph = (symbol: string) => (symbol.length > 1 ? symbol.replace(/^[A-Z]+/, "") || symbol : symbol);
/** What a currency tile shows: the sign alone where there is one (GH₵ → ₵), else the whole symbol (KSh, R). */
const tileGlyph = (symbol: string) => (/[^A-Za-z]/.test(symbol) ? symbol.replace(/[A-Za-z]+/g, "") || symbol : symbol);
const currency = (code: string) => CURRENCIES.find((c) => c.code === code)!;

/**
 * The currencies you can invoice in, as overlapping round badges, like the avatars of the people
 * in a shared design file. Sized in em, so it scales with the heading it sits in. Decorative: the
 * heading already says it in words, so screen readers skip it.
 */
function CurrencyStack({ start = 0 }: { start?: number }) {
  const shown = STACK_CODES.map(currency);
  return (
    <span aria-hidden className="ml-[0.06em] inline-flex items-center align-[0.06em]">
      {shown.map((c, i) => (
        <span
          key={c.code}
          title={c.name}
          className={cx(
            "stack-in relative flex h-[0.66em] w-[0.66em] shrink-0 items-center justify-center rounded-full border-[0.04em] border-paper",
            "shadow-[0_0_0_0.05em_var(--color-ink)] transition-transform duration-200 hover:z-20 hover:-translate-y-[0.08em]",
            i > 0 && "-ml-[0.18em]",
            STACK_TONES[i % STACK_TONES.length],
          )}
          style={{ ...delay(start + i * 80), zIndex: shown.length - i }}
        >
          <span className="text-[0.38em] leading-none font-medium tracking-normal">{glyph(c.symbol)}</span>
        </span>
      ))}
      {/* "+N" for the rest, like a collaborator count. */}
      <span
        className="stack-in relative -ml-[0.18em] flex h-[0.66em] min-w-[0.66em] shrink-0 items-center justify-center rounded-full border-[0.04em] border-paper bg-ink px-[0.12em] shadow-[0_0_0_0.05em_var(--color-ink)]"
        style={delay(start + shown.length * 80)}
      >
        <span className="font-mono text-[0.28em] leading-none font-medium tracking-normal">+{CURRENCIES.length - shown.length}</span>
      </span>
    </span>
  );
}

/** The tiles that float around the hero's phone: where they sit, how they turn and what they show. */
const HERO_TILES: { face: TileFace; size: "sm" | "md" | "lg"; turn: number; at: number; place: string }[] = [
  { face: { coin: "NIM" }, size: "lg", turn: 8, at: 0, place: "-top-8 right-[2%]" },
  { face: { coin: "USDT" }, size: "md", turn: -7, at: -2000, place: "top-[46%] -left-4 xl:-left-10" },
  { face: { glyph: "₦" }, size: "md", turn: 9, at: -3500, place: "bottom-[8%] left-[6%]" },
  { face: { glyph: "€" }, size: "sm", turn: -10, at: -1200, place: "-top-6 left-[16%]" },
];

function Hero() {
  const numbers = useLiveNumbers();
  return (
    <section className="on-ink relative overflow-hidden bg-ink text-paper">
      <Container className="relative grid items-center gap-14 pt-10 pb-20 sm:pt-16 lg:grid-cols-[1.1fr_1fr] lg:gap-6 lg:pt-20 lg:pb-28">
        <div>
          <h1 className="text-display-xl">
            <Words text="Invoice in your" start={100} />{" "}
            {/* "currency." and its stack wrap together, so the stack never ends up on a line of its own. */}
            <span className="whitespace-nowrap">
              <Words text="currency." start={310} />
              <CurrencyStack start={420} />
            </span>
            {/* The second half steps down a size, so the coin logos fit on one line beside it. */}
            <span className="mt-4 block text-display-md text-paper/55">
              <Words text="Get paid in NIM or USDT." start={420} />
            </span>
          </h1>
          <p className="fade-up mt-7 max-w-lg text-body-lg text-paper/70" style={delay(800)}>
            For freelancers and small businesses. Send <strong className="font-medium text-paper">one link</strong>. Your client pays from
            their wallet, straight into yours, and we check it on the blockchain.
          </p>
          <div id="start" className="fade-up mt-8 max-w-md scroll-mt-24" style={delay(950)}>
            <CallToAction />
          </div>
          {/* The live count, where a product page would put its award. Space is kept so nothing jumps when it loads. */}
          <div className="fade-up mt-10 min-h-16 max-w-md" style={delay(1100)}>
            {!!numbers?.paid && (
              <Link href="/stats" className="group flex items-center gap-4">
                <span className="text-display-md tabular-nums">{numbers.paid.toLocaleString("en-US")}</span>
                <span className="text-body-sm text-paper/60">
                  payments verified on-chain,
                  <br />
                  each linked to its transaction{" "}
                  <span aria-hidden className="inline-block transition-transform group-hover:translate-x-1">
                    →
                  </span>
                </span>
              </Link>
            )}
          </div>
        </div>
        <div className="fade-up relative px-6 sm:px-12 lg:px-4" style={delay(400)}>
          <div className="pointer-events-none absolute inset-0 hidden sm:block">
            {HERO_TILES.map((t, i) => (
              <Tile key={i} face={t.face} size={t.size} turn={t.turn} floatDelay={t.at} className={cx("absolute", t.place)} />
            ))}
          </div>
          <HeroPhone />
        </div>
      </Container>
    </section>
  );
}

function TryDemo() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <Button
        variant="inverseOutline"
        loading={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            const { invoice } = await api<{ invoice: PublicInvoice }>("/api/demo", { method: "POST" });
            router.push(`/i/${invoice.id}`);
          } catch (e) {
            setError((e as Error).message);
            setBusy(false);
          }
        }}
      >
        Pay a sample invoice (≈ $0.05)
      </Button>
      {error && (
        <div className="basis-full">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
    </>
  );
}

function CallToAction() {
  const { state } = useNimiq();
  const { signIn, busy, error } = useSignIn();
  return (
    <div className="space-y-3">
      {state === "checking" ? (
        <Loader compact />
      ) : state === "ready" ? (
        <>
          <Button variant="inverse" size="lg" block loading={busy} onClick={signIn} className="group">
            Start invoicing: sign in with Nimiq Pay
            <span aria-hidden className="transition-transform group-hover:translate-x-1">
              →
            </span>
          </Button>
          <p className="text-center text-caption text-paper/60">Signing a message proves the wallet is yours. It costs nothing.</p>
          {error && <Alert kind="error">{error}</Alert>}
        </>
      ) : (
        <OpenInNimiqPay text="NimBill is a Nimiq Pay Mini App. Open it in Nimiq Pay to create invoices and pay them." />
      )}
      {/* The smaller ways in, side by side like a row of download buttons. */}
      <div className="flex flex-wrap gap-2">
        <TryDemo />
        <LinkButton href="/pay" variant="inverseOutline">
          Pay an invoice
        </LinkButton>
      </div>
    </div>
  );
}

/** The currencies shown as tiles. The rest are counted under them. */
const TILE_CODES = ["NGN", "GHS", "KES", "ZAR", "USD", "EUR"] as const;

function CurrencySection() {
  const shown = TILE_CODES.map(currency);
  const rest = CURRENCIES.filter((c) => !(TILE_CODES as readonly string[]).includes(c.code));
  return (
    <section aria-labelledby="currencies-title" className="on-ink border-t border-paper/10 bg-ink text-paper">
      <Container className="py-20 sm:py-28">
        <div id="currencies-title">
          <StepHeading first="Bill in your" second="own currency." />
        </div>
        <Reveal delayMs={120}>
          <p className="mt-8 max-w-xl text-body-lg text-paper/70">
            Price the job in naira, cedis, shillings or any of {CURRENCIES.length} currencies. Your client pays the live rate in{" "}
            <CoinText>NIM or USDT</CoinText>, locked for 5 minutes.
          </p>
        </Reveal>
        <ul className="mt-14 grid grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-3 lg:grid-cols-6">
          {shown.map((c, i) => (
            // Every other tile sits lower, so the row reads as loose cards rather than a table.
            <li key={c.code} className={cx(i % 2 === 1 && "lg:mt-10")}>
              <Reveal delayMs={i * 80}>
                <Tile face={{ glyph: tileGlyph(c.symbol) }} size="md" turn={(i % 3) * 5 - 5} />
                <p className="mt-4 text-title-sm">{c.name}</p>
                <p className="mt-1 font-mono text-caption text-paper/60">
                  {c.code} · {c.symbol}
                </p>
              </Reveal>
            </li>
          ))}
        </ul>
        <Reveal delayMs={200}>
          <p className="mt-12 font-mono text-caption text-paper/60">+ {rest.map((c) => c.code).join(" · ")}</p>
        </Reveal>
      </Container>
    </section>
  );
}

function HowSection() {
  return (
    <section id="how" aria-labelledby="how-title" className="on-ink scroll-mt-16 border-t border-paper/10 bg-ink text-paper">
      <Container className="py-20 sm:py-28">
        <div id="how-title">
          <StepHeading size="xl" first="One link from you," second="paid from their wallet." />
        </div>
        <div className="mt-12 sm:mt-16">
          <FlowLanes />
        </div>
      </Container>
    </section>
  );
}

function SectionHead({ label, title, text, center }: { label: string; title: ReactNode; text?: ReactNode; center?: boolean }) {
  return (
    <Reveal className={cx("max-w-2xl", center && "mx-auto text-center")}>
      <Eyebrow>{label}</Eyebrow>
      <h2 className="mt-3 text-display-lg">{withCoins(title)}</h2>
      {text && <p className={cx("mt-4 text-body-lg text-muted", center && "mx-auto max-w-xl")}>{withCoins(text)}</p>}
    </Reveal>
  );
}

function FeaturesSection() {
  return (
    <section id="features" aria-labelledby="features-title" className="scroll-mt-16 border-b border-line">
      <Container className="py-20 sm:py-28">
        <div id="features-title">
          <StepHeading first="Everything after" second="you hit send." />
        </div>
        <Reveal delayMs={120}>
          <p className="mt-8 max-w-xl text-body-lg text-muted">
            NimBill runs inside Nimiq Pay. Here is what it does once you&apos;re in, each one as it looks on your screen.
          </p>
        </Reveal>
        <div className="mt-14 sm:mt-20">
          <FeatureGrid />
        </div>
      </Container>
    </section>
  );
}

function AnyChainSection() {
  return (
    <section id="any-chain" className="scroll-mt-16 border-b border-line bg-subtle">
      <Container className="pt-20 pb-6 sm:pt-28 sm:pb-10">
        <div className="grid items-center gap-10 lg:grid-cols-[0.95fr_1.05fr]">
          <div>
            <SectionHead
              label="Pay from any chain"
              title="Your client doesn't need Nimiq Pay."
              text="Clients can pay with USDT, USDC, BTC, ETH, SOL and 6 more coins across 10+ networks from any wallet or exchange. You still receive exact USDT on Polygon straight in Nimiq Pay."
            />
            <Reveal delayMs={180} className="mt-6 flex flex-wrap items-center gap-3">
              <span className="rounded-full border border-ink bg-ink px-2.5 py-1 font-mono text-eyebrow text-paper">
                22 ROUTES · 11 COINS
              </span>
              <span className="rounded-full border border-line bg-paper px-2.5 py-1 font-mono text-eyebrow text-muted">
                Automatic refund if short
              </span>
              <TextLink href="/blog/pay-from-any-chain" muted className="text-sm">
                Read how it works →
              </TextLink>
            </Reveal>
          </div>
          <Reveal delayMs={150}>
            <AnyChainVisualizer />
          </Reveal>
        </div>
      </Container>
      <SupportedCoinsMarquee />
    </section>
  );
}

function CountUp({ value }: { value: number }) {
  const [ref, inView] = useInView<HTMLSpanElement>(0.5);
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (!inView || reduced) return;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / 1400);
      setShown(Math.round(value * (1 - Math.pow(1 - p, 3))));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [inView, value, reduced]);
  return (
    <span ref={ref} className="tabular-nums">
      {(reduced ? value : shown).toLocaleString("en-US")}
    </span>
  );
}

/** A phrase in the promise that stands out from the grey around it. */
function Strong({ children }: { children: ReactNode }) {
  return <span className="text-ink">{children}</span>;
}

/**
 * What NimBill promises, as one large paragraph with the key words in black, then the live numbers
 * that back it up.
 */
function PromiseSection() {
  const numbers = useLiveNumbers();
  const cells: { label: string; value: ReactNode }[] = [
    { label: "Payments verified on-chain", value: numbers ? <CountUp value={numbers.paid} /> : "—" },
    { label: "Invoices created", value: numbers ? <CountUp value={numbers.created} /> : "—" },
    { label: "Currencies", value: <CountUp value={CURRENCIES.length} /> },
    { label: "Price lock", value: "5 min" },
  ];
  return (
    <section className="border-b border-line">
      <Container className="py-20 sm:py-28">
        <Reveal>
          <p className="max-w-5xl text-display-md text-muted">
            Your client pays <Strong>from their wallet, straight into yours</Strong>. They need <Strong>no account</Strong>, and can pay in{" "}
            <Strong>
              <CoinText>NIM or USDT</CoinText>
            </Strong>{" "}
            or from <Strong>10+ chains</Strong>. Every payment is <Strong>checked on the blockchain</Strong>. NimBill is{" "}
            <Strong>free to use</Strong>, and your money <Strong>never passes through us</Strong>.
          </p>
        </Reveal>
        <Reveal delayMs={150} className="mt-14 sm:mt-20">
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line lg:grid-cols-4">
            {cells.map((c) => (
              <div key={c.label} className="bg-paper p-5 sm:p-7">
                <p className="text-display-md">{c.value}</p>
                <p className="mt-2 text-body-sm text-muted">{c.label}</p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-right text-sm">
            <TextLink href="/stats" muted>
              See every payment →
            </TextLink>
          </p>
        </Reveal>
      </Container>
    </section>
  );
}

/** The paying side in three short lines, each led by its point in bold. */
const PAY_POINTS = [
  { lead: "No account needed.", text: "Paste the number you were sent to see the invoice." },
  { lead: "Any wallet.", text: "Pay from Nimiq Pay or any other wallet." },
  { lead: "Checked on-chain.", text: "The invoice turns paid once the transaction is found." },
];

function PaySection() {
  return (
    <section className="border-b border-line bg-subtle">
      <Container className="grid items-center gap-12 py-20 sm:py-28 lg:grid-cols-2">
        <div>
          <StepHeading size="xl" first="Got a Nimbill" second="number?" />
          <Reveal delayMs={120}>
            <ul className="mt-8 max-w-md space-y-3 text-body-lg text-muted">
              {PAY_POINTS.map((p) => (
                <li key={p.lead}>
                  <span className="font-medium text-ink">{p.lead}</span> {p.text}
                </li>
              ))}
            </ul>
            <p className="mt-6 text-sm">
              <TextLink href="/g" muted>
                Check a gift card instead →
              </TextLink>
            </p>
          </Reveal>
        </div>
        <Reveal delayMs={150}>
          <PayByNumber />
        </Reveal>
      </Container>
    </section>
  );
}

/** The tiles in the closing row: the two coins you're paid in and a few of the currencies you bill in. */
const CLOSING_TILES: TileFace[] = [{ coin: "NIM" }, { glyph: "₦" }, { coin: "USDT" }, { glyph: "$" }, { glyph: "₵" }, { glyph: "€" }];

function FinalCall() {
  return (
    <section className="on-ink relative overflow-hidden border-b border-ink bg-ink text-paper">
      <Container className="relative py-24 sm:py-32">
        <StepHeading first="Your next invoice," second="paid in a minute." />
        <Reveal delayMs={120}>
          <p className="mt-8 max-w-md text-body-lg text-paper/70">Free to use. Your money never passes through us.</p>
          <div className="mt-8 flex flex-wrap gap-2">
            <a href="#start" className={buttonStyles({ variant: "inverse", size: "lg" })}>
              Start invoicing ↑
            </a>
            <LinkButton href="/docs" variant="inverseOutline" size="lg">
              Read the docs
            </LinkButton>
          </div>
        </Reveal>
        <Reveal delayMs={220}>
          <ul aria-hidden className="mt-16 flex flex-wrap gap-3 sm:gap-4">
            {CLOSING_TILES.map((face, i) => (
              <li key={i}>
                <Tile face={face} size="sm" turn={i % 2 ? 6 : -6} />
              </li>
            ))}
          </ul>
        </Reveal>
      </Container>
    </section>
  );
}
