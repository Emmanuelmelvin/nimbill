"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { PayByNumber } from "@/components/PayByNumber";
import {
  Alert,
  Badge,
  Button,
  CoinText,
  Eyebrow,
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
import { GiftCardSection } from "./GiftCardShowcase";
import { HeroPhone } from "./HeroPhone";

/** Inline style that sets the animation / transition delay used by the classes in globals.css. */
const delay = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

/**
 * The signed-out home page. It shows the product rather than describing it: a phone that plays the
 * whole invoice-to-paid flow, the gift cards, and a moving screen for each other feature.
 */
export function Landing() {
  return (
    <div className="bleed">
      <Nav />
      <Hero />
      <CurrencyTicker />
      <GiftCardSection />
      <FeaturesSection />
      <AnyChainSection />
      <AgentSection />
      <LiveStats />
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
  { href: "#gift-cards", label: "Gift cards" },
  { href: "#features", label: "Features" },
  { href: "#ai", label: "AI" },
  { href: "/stats", label: "Payments" },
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
    <header ref={root} className="no-print sticky top-0 z-30 border-b border-line bg-paper/85 backdrop-blur-md">
      <Container className="flex h-16 items-center justify-between gap-2">
        <Link href="/" className="flex shrink-0 items-center gap-2 text-ink" aria-label="NimBill home" onClick={close}>
          <LogoMark />
          <span className="text-title">NimBill</span>
        </Link>
        <nav aria-label="Page" className="flex min-w-0 items-center gap-1 sm:gap-2">
          {BAR_LINKS.map((l) => (
            <NavLink key={l.href} href={l.href} className="hidden px-3 py-2 text-sm whitespace-nowrap text-muted hover:text-ink md:block">
              {l.label}
            </NavLink>
          ))}
          <a href="#start" onClick={close} className={buttonStyles({ size: "sm", className: "whitespace-nowrap" })}>
            Get started
          </a>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={menuId}
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((o) => !o)}
            className={cx(
              "flex h-9 shrink-0 items-center gap-2 rounded-full border px-2.5 font-mono text-eyebrow font-semibold uppercase transition-colors",
              open ? "border-ink bg-ink text-paper" : "border-ink text-ink hover:bg-subtle",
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
          <div aria-hidden className="fixed inset-x-0 top-16 bottom-0 -z-10 bg-ink/30" />
          <div
            id={menuId}
            className="menu-in absolute inset-x-0 top-full max-h-[calc(100dvh-4rem)] overflow-y-auto border-b border-ink bg-paper"
          >
            <Container className="grid gap-8 py-6 sm:grid-cols-2 sm:py-8">
              {NAV_GROUPS.map((g) => (
                <div key={g.title}>
                  <Eyebrow>{g.title}</Eyebrow>
                  <ul className="mt-3 border-t border-line">
                    {g.items.map((item) => (
                      <li key={item.href} className="border-b border-line">
                        <NavLink href={item.href} onClick={close} className="group flex items-center justify-between gap-4 py-3">
                          <span className="min-w-0">
                            <span className="block font-semibold">{item.label}</span>
                            <span className="mt-0.5 block text-sm text-muted">
                              <CoinText>{item.text}</CoinText>
                            </span>
                          </span>
                          <span
                            aria-hidden
                            className="shrink-0 text-muted transition-transform group-hover:translate-x-1 group-hover:text-ink"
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
        <span key={i} className="inline-block overflow-hidden pb-[0.08em] align-bottom">
          <span className="word-in inline-block" style={delay(start + i * 70)}>
            {coinText(word)}
            {" "}
          </span>
        </span>
      ))}
    </>
  );
}

// The badges in the hero's currency stack, in order. Four, so the stack fits on the line after
// "currency." at every width instead of splitting the headline; "+N" counts the rest.
const STACK_CODES = ["NGN", "USD", "EUR", "GHS"] as const;
// Fill styles taking turns, so overlapping neighbours stay easy to tell apart in black and white.
const STACK_TONES = ["bg-ink text-paper", "bg-paper text-ink", "bg-subtle text-ink"];
/** One glyph per badge: GH₵ → ₵, so it fits a circle. */
const glyph = (symbol: string) => (symbol.length > 1 ? symbol.replace(/^[A-Z]+/, "") || symbol : symbol);

/**
 * The currencies you can invoice in, as overlapping round badges, like the avatars of the people
 * in a shared design file. Sized in em, so it scales with the heading it sits in. Decorative: the
 * heading already says it in words, so screen readers skip it.
 */
function CurrencyStack({ start = 0 }: { start?: number }) {
  const shown = STACK_CODES.map((code) => CURRENCIES.find((c) => c.code === code)!);
  return (
    <span aria-hidden className="ml-[0.06em] inline-flex items-center align-[0.06em]">
      {shown.map((c, i) => (
        <span
          key={c.code}
          title={c.name}
          className={cx(
            "stack-in relative flex h-[0.66em] w-[0.66em] shrink-0 items-center justify-center rounded-full border-[0.04em] border-ink",
            "shadow-[0_0_0_0.05em_var(--color-paper)] transition-transform duration-200 hover:z-20 hover:-translate-y-[0.08em]",
            i > 0 && "-ml-[0.18em]",
            STACK_TONES[i % STACK_TONES.length],
          )}
          style={{ ...delay(start + i * 80), zIndex: shown.length - i }}
        >
          <span className="text-[0.38em] leading-none font-semibold tracking-normal">{glyph(c.symbol)}</span>
        </span>
      ))}
      {/* "+N" for the rest, like a collaborator count. */}
      <span
        className="stack-in relative -ml-[0.18em] flex h-[0.66em] min-w-[0.66em] shrink-0 items-center justify-center rounded-full border-[0.04em] border-ink bg-paper px-[0.12em] shadow-[0_0_0_0.05em_var(--color-paper)]"
        style={delay(start + shown.length * 80)}
      >
        <span className="font-mono text-[0.28em] leading-none font-semibold tracking-normal">+{CURRENCIES.length - shown.length}</span>
      </span>
    </span>
  );
}

function Hero() {
  return (
    <section className="relative overflow-hidden border-b border-line bg-linear-to-b from-subtle to-paper">
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="grid-bg absolute inset-0 opacity-60" />
        {/* Soft colour behind the phone. */}
        <div className="lp-glow absolute top-16 right-[4%] h-[26rem] w-[26rem] rounded-full bg-[#21bca5]/20 blur-3xl" />
        <div className="lp-glow absolute right-[22%] bottom-0 h-72 w-72 rounded-full bg-[#e9b213]/20 blur-3xl" style={delay(-7000)} />
      </div>
      <Container className="relative grid items-center gap-14 pt-10 pb-16 sm:pt-14 lg:grid-cols-[1.05fr_1fr] lg:gap-8 lg:pt-20 lg:pb-24">
        <div>
          <a
            href="#gift-cards"
            className="fade-up group inline-flex items-center gap-2 rounded-full border border-line bg-paper py-1 pr-3 pl-1 text-sm shadow-sm transition-colors hover:border-ink"
            style={delay(0)}
          >
            <Badge variant="solid">New</Badge>
            Gift cards and prepaid balances
            <span aria-hidden className="text-muted transition-transform group-hover:translate-x-0.5">
              →
            </span>
          </a>
          <h1 className="mt-6 text-[2.7rem] leading-[0.98] font-medium tracking-[-0.05em] sm:text-6xl lg:text-[4.4rem]">
            <Words text="Invoice in your" start={100} />
            {/* "currency." and its stack wrap together, so the stack never ends up on a line of its own. */}
            <span className="whitespace-nowrap">
              <Words text="currency." start={310} />
              <CurrencyStack start={420} />
            </span>
            <br />
            <span className="text-muted">
              <Words text="Get paid in NIM or USDT." start={420} />
            </span>
          </h1>
          <p className="fade-up mt-6 max-w-md text-base text-muted sm:text-lg" style={delay(800)}>
            For freelancers and small businesses. Send one link. Your client pays from their wallet, straight into yours, and we check it on
            the blockchain.
          </p>
          <div id="start" className="fade-up mt-8 max-w-md scroll-mt-24" style={delay(950)}>
            <CallToAction />
          </div>
          <ul className="fade-up mt-6 flex flex-wrap gap-2" style={delay(1100)}>
            {["No account for clients", "Wallet to wallet", `${CURRENCIES.length} currencies`, "Pay from 10+ chains"].map((t) => (
              <li key={t} className="rounded-full border border-line bg-paper px-2 py-1 font-mono text-eyebrow text-muted">
                {t}
              </li>
            ))}
          </ul>
        </div>
        <div className="fade-up px-6 sm:px-12 lg:px-0" style={delay(400)}>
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
        variant="secondary"
        block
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
        Try it: pay a sample invoice (≈ $0.05)
      </Button>
      {error && <Alert kind="error">{error}</Alert>}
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
          <Button size="lg" block loading={busy} onClick={signIn} className="group">
            Start invoicing — sign in with Nimiq Pay
            <span aria-hidden className="transition-transform group-hover:translate-x-1">
              →
            </span>
          </Button>
          <p className="text-center text-xs text-muted">Signing a message proves the wallet is yours. It costs nothing.</p>
          {error && <Alert kind="error">{error}</Alert>}
        </>
      ) : (
        <OpenInNimiqPay text="NimBill is a Nimiq Pay Mini App. Open it in Nimiq Pay to create invoices and pay them." />
      )}
      <TryDemo />
    </div>
  );
}

/** A black band of the currencies you can bill in, scrolling sideways. */
function CurrencyTicker() {
  const items = CURRENCIES.map((c) => `${c.symbol} ${c.code}`);
  const row = (hidden?: boolean) => (
    <ul aria-hidden={hidden || undefined} className="flex shrink-0">
      {items.map((t) => (
        <li key={t} className="flex items-center gap-6 pr-6 font-mono text-sm tracking-wider whitespace-nowrap">
          {t}
          <span aria-hidden className="h-1.5 w-1.5 bg-paper/40" />
        </li>
      ))}
    </ul>
  );
  return (
    <section aria-label={`Bill in ${CURRENCIES.length} currencies`} className="overflow-hidden border-b border-ink bg-ink py-4 text-paper">
      <div className="marquee flex w-max">
        {row()}
        {row(true)}
      </div>
    </section>
  );
}

/** Fades and lifts its content in when it scrolls into view. */
function Reveal({ children, delayMs = 0, className }: { children: ReactNode; delayMs?: number; className?: string }) {
  const [ref, inView] = useInView<HTMLDivElement>(0.15);
  return (
    <div ref={ref} data-in={inView || undefined} style={delay(delayMs)} className={cx("reveal", className)}>
      {children}
    </div>
  );
}

function SectionHead({ label, title, text, center }: { label: string; title: ReactNode; text?: ReactNode; center?: boolean }) {
  return (
    <Reveal className={cx("max-w-2xl", center && "mx-auto text-center")}>
      <Eyebrow>{label}</Eyebrow>
      <h2 className="mt-3 text-4xl leading-[1.02] font-medium tracking-[-0.045em] sm:text-5xl">{withCoins(title)}</h2>
      {text && <p className={cx("mt-4 text-muted sm:text-lg", center && "mx-auto max-w-xl")}>{withCoins(text)}</p>}
    </Reveal>
  );
}

function FeaturesSection() {
  return (
    <section id="features" className="scroll-mt-16 border-b border-line">
      <Container className="py-16 sm:py-24">
        <SectionHead
          center
          label="Everything in one app"
          title="Everything after you hit send."
          text="NimBill runs inside Nimiq Pay. Here is what it does once you're in, each one as it looks on your screen."
        />
        <div className="mt-12 sm:mt-16">
          <FeatureGrid />
        </div>
      </Container>
    </section>
  );
}

function AnyChainSection() {
  return (
    <section id="any-chain" className="scroll-mt-16 border-b border-line bg-subtle">
      <Container className="pt-16 pb-6 sm:pt-24 sm:pb-10">
        <div className="grid items-center gap-10 lg:grid-cols-[0.95fr_1.05fr]">
          <div>
            <SectionHead
              label="Pay from any chain"
              title="Your client doesn't need Nimiq Pay."
              text="Clients can pay with USDT, USDC, BTC, ETH, SOL and 6 more coins across 10+ networks from any wallet or exchange. You still receive exact USDT on Polygon straight in Nimiq Pay."
            />
            <Reveal delayMs={180} className="mt-6 flex flex-wrap items-center gap-3">
              <span className="rounded-full border border-ink bg-ink px-2.5 py-1 font-mono text-eyebrow font-semibold text-paper">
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

type StatsResponse = { invoicesCreated: number; groups: { count: number }[] };

function LiveStats() {
  const [stats, setStats] = useState<{ paid: number; created: number } | null>(null);
  useEffect(() => {
    let alive = true;
    api<StatsResponse>("/api/stats")
      .then((s) => alive && setStats({ paid: s.groups.reduce((n, g) => n + g.count, 0), created: s.invoicesCreated }))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const cells: { label: string; value: ReactNode }[] = [
    { label: "Payments verified on-chain", value: stats ? <CountUp value={stats.paid} /> : "—" },
    { label: "Invoices created", value: stats ? <CountUp value={stats.created} /> : "—" },
    { label: "Currencies", value: <CountUp value={CURRENCIES.length} /> },
    { label: "Price lock", value: "5 min" },
  ];

  return (
    <section className="border-b border-line">
      <Container className="py-14 sm:py-20">
        <Reveal>
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line lg:grid-cols-4">
            {cells.map((c) => (
              <div key={c.label} className="bg-paper p-5 sm:p-7">
                <p className="text-4xl font-semibold tracking-[-0.04em] sm:text-5xl">{c.value}</p>
                <p className="mt-2 text-sm text-muted">{c.label}</p>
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

function PaySection() {
  return (
    <section className="border-b border-line bg-subtle">
      <Container className="grid items-center gap-10 py-16 sm:py-20 lg:grid-cols-2">
        <SectionHead
          label="Paying someone?"
          title="Got a Nimbill number?"
          text="No account needed. Paste the number you were sent to see the invoice and pay it from Nimiq Pay or any other wallet."
        />
        <Reveal delayMs={150}>
          <PayByNumber />
        </Reveal>
      </Container>
    </section>
  );
}

function FinalCall() {
  return (
    <section className="relative overflow-hidden border-b border-ink bg-ink text-paper">
      <div aria-hidden className="grid-bg-dark pointer-events-none absolute inset-0" />
      <div
        aria-hidden
        className="lp-glow pointer-events-none absolute -bottom-24 left-1/2 h-80 w-[36rem] -translate-x-1/2 rounded-full bg-[#e9b213]/15 blur-3xl"
      />
      <Container className="relative py-20 text-center sm:py-28">
        <Reveal>
          {/* The mark's "N" is drawn in paper colour, so it sits on a white tile here. */}
          <span className="inline-flex bg-paper p-2 text-ink">
            <LogoMark size={40} />
          </span>
          <h2 className="mx-auto mt-6 max-w-2xl text-4xl leading-[1.02] font-medium tracking-[-0.045em] sm:text-6xl">
            Your next invoice could be paid in a minute.
          </h2>
          <p className="mx-auto mt-4 max-w-md text-paper/70">Free to use. Your money never passes through us.</p>
          <a href="#start" className={buttonStyles({ variant: "secondary", size: "lg", className: "mt-8 border-paper" })}>
            Start invoicing ↑
          </a>
        </Reveal>
      </Container>
    </section>
  );
}
