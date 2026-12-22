import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Notice, PageHero, Prose } from "@/components/site/SiteShell";
import { AnchorButton, Badge, Card, CopyButton, Eyebrow, LinkButton, cx } from "@/components/ui";
import { pageMetadata } from "@/lib/site";
import { LiveUsage } from "./LiveUsage";

export const metadata: Metadata = pageMetadata({
  title: "Funding proposal",
  ogTitle: "NimBill: funding proposal to the Nimiq Community Council",
  description:
    "NimBill asks the Nimiq Community Council for 4,750 USD in NIM over 6 months to get freelancers paid in NIM for real work: the plan, budget, milestones and risks.",
  path: "/proposal",
});

const PAYOUT_ADDRESS = "NQ88 1K9G VL84 TG9H M769 CSLB HY84 9XH0 CFEF";
const FORUM = "https://forum.nimiq.community";
const GITHUB = "https://github.com/Emmanuelmelvin/nimbill";

const AT_A_GLANCE = [
  { label: "Asking for", value: "4,750 USD", sub: "paid in NIM" },
  { label: "Over", value: "6 months", sub: "January to June 2027" },
  { label: "Paid in", value: "3 parts", sub: "40% · 30% · 30%" },
  { label: "Code", value: "MIT", sub: "open source, stays open" },
];

const STEPS = [
  {
    title: "Create",
    text: "The freelancer writes an invoice in Naira, Shillings, Cedis, Euros or any of 19 currencies. The NIM total shows as they type.",
  },
  {
    title: "Share",
    text: "One link by WhatsApp, a QR code or a short NMN- number. The client doesn't need an account.",
  },
  {
    title: "Pay",
    text: "The client taps Get price. The NIM amount is locked for 5 minutes and rounded up, so the freelancer never gets less than they asked for.",
  },
  {
    title: "Checked",
    text: "NimBill reads the payment from the Nimiq blockchain before it marks the invoice paid. Both sides get a receipt with the rate and a link to the transaction.",
  },
];

const LIVE_FEATURES = [
  "Invoices with line items, due dates, reminders, overdue tracking, PDF receipts and CSV export",
  "A public pay page for every user, with products and gift cards",
  "Invoices you can schedule for a later day, or repeat weekly, monthly or yearly",
  "NIM cheques: send NIM as a link, or lock it to someone's @tag",
  "One-tap staking of the NIM you've been paid, with a pool you pick",
  "Pay with NimBill for online stores: signed webhooks, no API key",
  "nimbill-mcp on npm: a wallet for AI agents with spending limits the owner sets",
  "Freelancers who want dollars can choose to be paid in USDT on Polygon instead",
];

const ON_NIMIQ = [
  {
    title: "Invoice payments",
    text: "Every NIM payment carries the invoice reference in its transaction data, and NimBill reads it from the Nimiq chain.",
  },
  { title: "Cheques", text: "The NIM sits behind a time lock on the Nimiq chain. NimBill can't move it alone." },
  { title: "Staking", text: "Freelancers stake what they earn with a Nimiq validator pool in one tap." },
  { title: "Sending by @tag", text: "Users send NIM to each other by tag, checked on the Nimiq chain like invoices." },
  { title: "Sign-in", text: "You sign in by signing a message with your Nimiq wallet. There are no passwords." },
];

const ROADMAP_FIT: { id: string; name: string; fit: string }[] = [
  {
    id: "Bc.4",
    name: "Payment request links",
    fit: "Invoices priced in your currency, a locked rate, links and QR codes, receipts and store webhooks. A working version anyone can test a spec against.",
  },
  {
    id: "Bc.5",
    name: "Cashlinks",
    fit: "NIM cheques as a link, or locked to one @tag, that the writer can always take back.",
  },
  {
    id: "Ah.4",
    name: "Agentic payments",
    fit: "nimbill-mcp gives an AI agent its own wallet with spending limits, and it's live on npm.",
  },
  {
    id: "Bg.6",
    name: "Non-crypto audience",
    fit: "Freelancers in emerging markets, pricing in Naira, Shillings and Cedis, sharing by WhatsApp.",
  },
];

const BUDGET = [
  {
    item: "Development and maintenance",
    usd: 3000,
    note: "6 months × 500. My time for the milestone work, fixes and support for the businesses I onboard. Not a full-time salary.",
  },
  {
    item: "Hosting and services",
    usd: 450,
    note: "6 months × 75. The app and database, the background worker that confirms payments after a client closes the tab, email, error monitoring and the domain.",
  },
  { item: "AI coding tools", usd: 600, note: "6 months × 100. The coding assistant I build NimBill with." },
  {
    item: "Bug bounty pool",
    usd: 400,
    note: "Paid in NIM to anyone who reports a real security bug in payment checking, cheques or sign-in. Any unused amount goes back to the Council.",
  },
  { item: "Translation review", usd: 300, note: "Native speakers to review the French, Portuguese and Swahili versions of the app." },
];
const BUDGET_TOTAL = BUDGET.reduce((n, b) => n + b.usd, 0);

const MILESTONES: { n: number; title: string; months: string; share: string; usd: number; when: string; items: ReactNode[] }[] = [
  {
    n: 1,
    title: "Ready for real businesses",
    months: "Months 1–2 · January–February 2027",
    share: "40%",
    usd: 1900,
    when: "Paid at the start",
    items: [
      <>
        <strong>A trust page in plain words:</strong> what NimBill&apos;s server does, what it can&apos;t do, and what still works if
        NimBill goes offline.
      </>,
      <>
        <strong>Safer cheques:</strong> the writer must save their refund key before a cheque can be funded, and the cheque page says
        plainly what happens after 30 days.
      </>,
      <>
        <strong>Payment seen, then confirmed:</strong> invoices show a payment the moment it&apos;s seen, then mark it confirmed once
        it&apos;s final on the chain.
      </>,
      <>
        <strong>French, Portuguese and Swahili</strong>, picked from Nimiq Pay&apos;s language setting and reviewed by native speakers.
      </>,
      <>
        <strong>Honest stats:</strong> <Link href="/stats">/stats</Link> counts only payments from a wallet that isn&apos;t the
        business&apos;s own, and leaves demo invoices out.
      </>,
      <>
        <strong>The bug bounty opens</strong>, with its rules posted in the forum thread.
      </>,
    ],
  },
  {
    n: 2,
    title: "Real use",
    months: "Months 3–4 · March–April 2027",
    share: "30%",
    usd: 1425,
    when: "Paid when the targets are shown",
    items: [
      <>
        <strong>At least 15 businesses</strong> have each been paid at least one invoice by a wallet other than their own.
      </>,
      <>
        <strong>At least 75 paid invoices</strong> from those businesses, settled in NIM on the Nimiq chain, every one linked on{" "}
        <Link href="/stats">/stats</Link>.
      </>,
      <>
        <strong>Two monthly usage reports:</strong> currencies used, NIM vs USDT, time to pay, and where payments failed.
      </>,
      <>
        <strong>Feedback in the App Roadmap threads</strong> for Bc.4 and Bc.5, based on what these businesses ran into.
      </>,
    ],
  },
  {
    n: 3,
    title: "Report back",
    months: "Months 5–6 · May–June 2027",
    share: "30%",
    usd: 1425,
    when: "Paid on the final report",
    items: [
      <>
        <strong>Two more monthly usage reports.</strong>
      </>,
      <>
        <strong>A write-up for the Ah.4 thread</strong> on how AI agents actually used the NimBill MCP wallet.
      </>,
      <>
        <strong>A final report:</strong> what worked, what didn&apos;t, the full usage numbers, every bug bounty payout, and what comes
        next.
      </>,
      <>
        <strong>Everything stays live and open source</strong> under the MIT license after the grant ends.
      </>,
    ],
  },
];

const NOT_FUNDED = [
  {
    title: "Withdrawals",
    text: "Turning NIM into USDC or USDT through Lendaswap. They stay switched off until they pass real-money tests.",
  },
  { title: "Paying from other chains", text: "Clients paying from other chains through NEAR Intents." },
  {
    title: "Cash-out to banks or mobile money",
    text: "Today it's only a waitlist. If it's ever built, it will go through a licensed partner, as a separate project.",
  },
];

const RISKS = [
  {
    title: "Running the code",
    text: "NimBill runs a web app and a background worker. GitHub runs the tests on every change, and error monitoring tells me when a payment gets stuck.",
  },
  {
    title: "Personal data",
    text: "NimBill stores wallet addresses, @tags, invoice details (client names, items, amounts), and an email only if the user adds one. Usage analytics leave personal data out. Webhook secrets are stored encrypted.",
  },
  {
    title: "Cheques",
    text: "Each cheque is held by a 2-of-2 wallet. One key half lives only in the link and never reaches NimBill's server; the other is the server's. Neither side can move the NIM alone, and after 30 days the writer can take it back with their refund key and no NimBill server.",
  },
  {
    title: "Gift cards",
    text: "Gift cards are store credit with one business. The money goes to that business when the card is bought; NimBill only keeps the record of what's left.",
  },
  {
    title: "If NimBill goes offline",
    text: "Payments still go straight to the freelancer's wallet, but invoices aren't marked paid until NimBill is back. It then finds earlier payments by their invoice reference.",
  },
];

const ATTESTATION = [
  "My project and requested funding comply with the Community Council guidelines (legal, gambling, financial advice, sanctions, fraud).",
  "I will not use funds for prohibited purposes.",
  "I will disclose conflicts, sponsorships, and material risks.",
  "I accept milestone reporting and the possibility of payout suspension for non-compliance.",
  "I'm not from a sanctioned country or a sanctioned individual.",
];

const usd = (n: number) => `${new Intl.NumberFormat("en").format(n)} USD`;

/** A full-width band with a numbered section label, used between the prose parts. */
function Band({ id, label, title, children }: { id: string; label: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="mx-auto mt-14 w-full max-w-3xl scroll-mt-24 px-4 sm:mt-16 sm:px-6">
      <div className="border-t border-ink pt-4">
        <Eyebrow>{label}</Eyebrow>
        <h2 className="mt-1 text-title-lg">{title}</h2>
      </div>
      <div className="mt-6">{children}</div>
    </section>
  );
}

const CONTENTS = [
  { href: "#project", label: "1. The project" },
  { href: "#goal", label: "2. The goal" },
  { href: "#budget", label: "3. Budget" },
  { href: "#timeline", label: "4. Timeline" },
  { href: "#completion", label: "5. How it's checked" },
  { href: "#milestones", label: "6. Milestones" },
  { href: "#compliance", label: "7. Rules and risks" },
];

export default function ProposalPage() {
  return (
    <>
      <PageHero
        eyebrow="Proposal to the Nimiq Community Council"
        title="Getting freelancers paid in NIM."
        lead="NimBill lets freelancers and small businesses send an invoice in their own currency and get paid in NIM, straight to their own wallet. It's built and live. This proposal asks for six months of support to put it in the hands of real businesses."
      >
        <div className="mt-8 flex flex-wrap gap-3">
          <LinkButton href="/">Try NimBill</LinkButton>
          <AnchorButton href={GITHUB} target="_blank" rel="noreferrer" variant="secondary">
            Read the code
          </AnchorButton>
        </div>
        <p className="mt-6 text-sm text-muted">
          By <strong className="text-ink">Emmanuel Chidi</strong> ·{" "}
          <a href={`${FORUM}/u/emmanuel_chidi`} className="underline underline-offset-4 hover:text-ink">
            @Emmanuel_Chidi
          </a>{" "}
          on the Nimiq forum · December 2026
        </p>
      </PageHero>

      <section className="border-b border-line">
        <div className="mx-auto grid w-full max-w-5xl grid-cols-2 lg:grid-cols-4">
          {AT_A_GLANCE.map((g, i) => (
            <div
              key={g.label}
              className={cx(
                "border-line px-4 py-6 sm:px-6",
                i % 2 === 1 && "border-l",
                i >= 2 && "border-t lg:border-t-0",
                i === 2 && "lg:border-l",
              )}
            >
              <Eyebrow>{g.label}</Eyebrow>
              <p className="mt-1 text-title-lg">{g.value}</p>
              <p className="mt-0.5 text-sm text-muted">{g.sub}</p>
            </div>
          ))}
        </div>
      </section>

      <nav aria-label="On this page" className="mx-auto mt-10 w-full max-w-3xl px-4 sm:px-6">
        <Eyebrow>On this page</Eyebrow>
        <ol className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
          {CONTENTS.map((c) => (
            <li key={c.href}>
              <a href={c.href} className="text-muted underline-offset-4 hover:text-ink hover:underline">
                {c.label}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <Prose>
        <h2 id="project">1. The project</h2>
        <h3>The problem</h3>
        <p>
          A freelancer in Lagos, Nairobi or Accra who works for clients abroad usually waits days for a bank transfer, loses a large part of
          it to fees and exchange rates, and has no clean record of what was paid. Crypto could fix that, but sending a client a wallet
          address and an amount in NIM confuses both sides: what&apos;s the price, at which rate, and did it arrive?
        </p>
        <h3>What NimBill does about it</h3>
      </Prose>

      <div className="mx-auto mt-6 w-full max-w-3xl px-4 sm:px-6">
        <ol className="grid gap-3 sm:grid-cols-2">
          {STEPS.map((s, i) => (
            <li key={s.title}>
              <Card padding="sm" className="h-full">
                <span className="font-mono text-eyebrow text-muted">{String(i + 1).padStart(2, "0")}</span>
                <p className="mt-1 font-semibold">{s.title}</p>
                <p className="mt-1 text-sm text-ink-soft">{s.text}</p>
              </Card>
            </li>
          ))}
        </ol>
      </div>

      <Prose>
        <p>
          <strong>NimBill never holds anyone&apos;s money.</strong> Every payment goes from the client&apos;s wallet to the
          freelancer&apos;s wallet.
        </p>
        <p>
          <strong>Who it&apos;s for:</strong> freelancers and small businesses, starting with West and East Africa. That&apos;s the audience
          the App Roadmap names for its last phase: freelancers, remittances, and people who save in dollars or euros.
        </p>
        <h3>What already works</h3>
        <ul>
          {LIVE_FEATURES.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
        <h3>How it uses the Nimiq blockchain</h3>
        <p>
          NIM is the default way to get paid, and all of it happens on the Nimiq chain. USDT on Polygon is an extra option for people who
          want dollars, and this grant pays for none of the Polygon or cross-chain work.
        </p>
      </Prose>

      <div className="mx-auto mt-6 w-full max-w-3xl px-4 sm:px-6">
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line">
          {ON_NIMIQ.map((o) => (
            <li key={o.title} className="flex flex-col gap-1 p-4 sm:flex-row sm:gap-4">
              <p className="shrink-0 font-semibold sm:w-40">{o.title}</p>
              <p className="text-sm text-ink-soft">{o.text}</p>
            </li>
          ))}
        </ul>
      </div>

      <Band id="usage" label="Live from /stats" title="Where it stands today">
        <LiveUsage />
        <p className="mt-4 leading-relaxed text-ink-soft">
          These numbers come straight from{" "}
          <Link href="/stats" className="underline underline-offset-4">
            NimBill&apos;s stats page
          </Link>
          , where every paid invoice links to its transaction. To be honest about them: most of these payments were my own tests. The
          product is built; real use is what&apos;s missing, and that&apos;s what this grant is for.
        </p>
      </Band>

      <Prose>
        <h2 id="goal">2. The goal</h2>
        <p>
          <strong>Real, repeated NIM payments for real work.</strong> Most Nimiq onboarding brings people in through games or rewards.
          NimBill brings in people who get paid in NIM for work they would do anyway. Their clients get a wallet because they need to pay a
          bill, and both sides have a reason to come back every month.
        </p>
        <ul>
          <li>
            <strong>Adoption.</strong> Each active freelancer brings in clients who have never used Nimiq. Every paid invoice is a NIM
            transaction on the Nimiq chain.
          </li>
          <li>
            <strong>A new everyday use.</strong> Getting paid for work, with a receipt an accountant can use.
          </li>
          <li>
            <strong>Data that&apos;s hard to get otherwise.</strong> Which currencies freelancers price in, how long clients take to pay,
            and where payments fail, published every month.
          </li>
        </ul>
        <h3>A test case for the App Roadmap</h3>
        <p>
          NimBill already does much of what these roadmap milestones will need. I&apos;m not asking the Council to treat it as the official
          answer to them. I&apos;d like it to be an open test case the Foundation can learn from, test its plans against, or borrow code
          from.
        </p>
      </Prose>

      <div className="mx-auto mt-6 w-full max-w-3xl px-4 sm:px-6">
        <ul className="grid gap-3">
          {ROADMAP_FIT.map((r) => (
            <li key={r.id}>
              <Card padding="sm" className="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-4">
                <div className="flex shrink-0 items-center gap-2 sm:w-52">
                  <Badge variant="solid">{r.id}</Badge>
                  <span className="font-semibold">{r.name}</span>
                </div>
                <p className="text-sm text-ink-soft">{r.fit}</p>
              </Card>
            </li>
          ))}
        </ul>
      </div>

      <Band id="budget" label="3. Budget" title={`${usd(BUDGET_TOTAL)}, paid in NIM`}>
        <p className="leading-relaxed text-ink-soft">
          Paid in NIM at the rate on the day each part is released, in three parts tied to the milestones below. NimBill is already built,
          so this isn&apos;t a grant to build something new: it pays for six months of running costs, the milestone work, and the time it
          takes to onboard real businesses.
        </p>
        <div className="mt-6 overflow-hidden overflow-x-auto rounded-2xl border border-ink">
          <table className="w-full min-w-[32rem] text-left text-sm">
            <thead className="bg-subtle font-mono text-eyebrow uppercase">
              <tr>
                <th className="px-4 py-2 font-semibold">Item</th>
                <th className="px-4 py-2 text-right font-semibold">USD</th>
                <th className="px-4 py-2 font-semibold">What it pays for</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {BUDGET.map((b) => (
                <tr key={b.item} className="align-top">
                  <td className="px-4 py-3 font-semibold">{b.item}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{new Intl.NumberFormat("en").format(b.usd)}</td>
                  <td className="px-4 py-3 text-ink-soft">{b.note}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-ink">
              <tr>
                <td className="px-4 py-3 font-semibold">Total</td>
                <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                  {new Intl.NumberFormat("en").format(BUDGET_TOTAL)}
                </td>
                <td className="px-4 py-3 text-ink-soft">The development line is the only payment to me.</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="mt-4 text-sm text-muted">
          I&apos;ll post receipts for translation reviews and a transaction link for every bug bounty payout.
        </p>
      </Band>

      <Band id="timeline" label="4. Timeline" title="Six months, three milestones">
        <ol className="grid gap-px overflow-hidden rounded-2xl border border-ink bg-ink sm:grid-cols-3">
          {MILESTONES.map((m) => (
            <li key={m.n} className="bg-paper p-4">
              <Eyebrow>Milestone {m.n}</Eyebrow>
              <p className="mt-1 font-semibold">{m.title}</p>
              <p className="mt-1 text-sm text-muted">{m.months}</p>
            </li>
          ))}
        </ol>
        <p className="mt-4 leading-relaxed text-ink-soft">
          Work starts in January 2027, or as soon as the Council and Team Nimiq approve it, and ends in June 2027.
        </p>
      </Band>

      <Band id="completion" label="5. How it's checked" title="Everything can be checked in public">
        <ul className="space-y-2 pl-5 leading-relaxed text-ink-soft [&>li]:list-[square]">
          <li>
            <strong className="text-ink">The live app</strong> at nimbill.mblob.me, and the code on GitHub.
          </li>
          <li>
            <strong className="text-ink">On-chain usage:</strong>{" "}
            <Link href="/stats" className="underline underline-offset-4">
              /stats
            </Link>{" "}
            links every counted payment to its transaction on the Nimiq blockchain, leaving out demo invoices and invoices paid from the
            business&apos;s own wallet.
          </li>
          <li>
            <strong className="text-ink">Monthly usage reports</strong> in the forum thread.
          </li>
          <li>
            <strong className="text-ink">Transaction links</strong> for every bug bounty payout, and receipts for translation reviews.
          </li>
        </ul>
        <p className="mt-4 leading-relaxed text-ink-soft">
          The project is complete when all three milestones are delivered and the final report is posted in the forum thread.
        </p>
      </Band>

      <Band id="milestones" label="6. Milestones" title="What each part of the money pays for">
        <ol className="space-y-4">
          {MILESTONES.map((m) => (
            <li key={m.n}>
              <Card tone="strong" padding="none">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line p-4 sm:p-5">
                  <div>
                    <Eyebrow>
                      Milestone {m.n} · {m.months}
                    </Eyebrow>
                    <h3 className="mt-1 text-title">{m.title}</h3>
                  </div>
                  <div className="text-right">
                    <p className="font-mono text-title tabular-nums">{usd(m.usd)}</p>
                    <p className="text-xs text-muted">
                      {m.share} in NIM · {m.when}
                    </p>
                  </div>
                </div>
                <ul className="space-y-2 p-4 pl-9 text-sm leading-relaxed text-ink-soft sm:p-5 sm:pl-10 [&_a]:underline [&_a]:underline-offset-4 [&_strong]:text-ink [&>li]:list-[square]">
                  {m.items.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </Card>
            </li>
          ))}
        </ol>
        <Notice title="If the targets aren't met">
          <p>
            If Milestone 2&apos;s targets aren&apos;t met by the end of month 4, I&apos;ll post the real numbers in the forum thread, and
            the Council decides whether to pay, reduce or hold the last two parts.
          </p>
        </Notice>
      </Band>

      <Band id="compliance" label="7. Rules and risks" title="Fitting the Council's Legal and Ethical Guideline Framework">
        <div className="grid gap-3 sm:grid-cols-2">
          <Card padding="sm">
            <Eyebrow>Responsible lead</Eyebrow>
            <p className="mt-1 font-semibold">Emmanuel Chidi, an individual</p>
            <p className="mt-1 text-sm text-ink-soft">
              <a href={`${FORUM}/u/emmanuel_chidi`} className="underline underline-offset-4">
                @Emmanuel_Chidi
              </a>{" "}
              on the Nimiq forum ·{" "}
              <a href={GITHUB} className="underline underline-offset-4">
                Emmanuelmelvin
              </a>{" "}
              on GitHub
            </p>
          </Card>
          <Card padding="sm">
            <Eyebrow>Payout wallet</Eyebrow>
            {/* Wraps only between the 4-character groups, so no group is split across lines. */}
            <p className="mt-1 font-mono text-sm">{PAYOUT_ADDRESS}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <CopyButton text={PAYOUT_ADDRESS.replace(/ /g, "")} label="Copy address" size="sm" />
              <span className="text-xs text-muted">I accept sanctions and AML screening of this address and of me.</span>
            </div>
          </Card>
        </div>

        <h3 className="mt-10 font-semibold">What this grant doesn&apos;t pay for</h3>
        <p className="mt-2 leading-relaxed text-ink-soft">
          NimBill doesn&apos;t hold anyone&apos;s money, and this grant pays for no exchange, swap, custody or money-transfer work. These
          existing features stay outside it, and I won&apos;t promote them in work the grant pays for:
        </p>
        <ul className="mt-4 divide-y divide-line overflow-hidden rounded-2xl border border-line">
          {NOT_FUNDED.map((n) => (
            <li key={n.title} className="flex flex-col gap-1 p-4 sm:flex-row sm:gap-4">
              <p className="shrink-0 font-semibold sm:w-48">{n.title}</p>
              <p className="text-sm text-ink-soft">{n.text}</p>
            </li>
          ))}
        </ul>

        <h3 className="mt-10 font-semibold">No financial advice</h3>
        <p className="mt-2 leading-relaxed text-ink-soft">
          The staking screen shows pools and what you have staked. It promises no returns and doesn&apos;t tell anyone to buy, sell or hold.
        </p>

        <h3 className="mt-10 font-semibold">What I&apos;ll say in public</h3>
        <p className="mt-2 leading-relaxed text-ink-soft">
          Posts in the forum thread and on X, describing only what is live and can be checked. I&apos;ll say NimBill &ldquo;never holds your
          money&rdquo; and &ldquo;checks every payment on the blockchain&rdquo;, because both are true in the code. I won&apos;t make claims
          about price, returns or usage that{" "}
          <Link href="/stats" className="underline underline-offset-4">
            /stats
          </Link>{" "}
          doesn&apos;t show.
        </p>

        <h3 className="mt-10 font-semibold">Risks</h3>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {RISKS.map((r) => (
            <li key={r.title}>
              <Card padding="sm" className="h-full">
                <p className="font-semibold">{r.title}</p>
                <p className="mt-1 text-sm text-ink-soft">{r.text}</p>
              </Card>
            </li>
          ))}
        </ul>

        <h3 className="mt-10 font-semibold">Conflicts of interest</h3>
        <p className="mt-2 leading-relaxed text-ink-soft">
          I have no financial, professional or close personal ties to any Council member. I receive no other funding or sponsorship for
          NimBill.
        </p>

        <Card tone="inverse" className="mt-10">
          <Eyebrow className="text-paper/70">Applicant attestation</Eyebrow>
          <ul className="mt-3 space-y-2 text-sm leading-relaxed">
            {ATTESTATION.map((a) => (
              <li key={a} className="flex gap-3">
                <span aria-hidden className="font-mono">
                  ✓
                </span>
                <span>{a}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-paper/70">Emmanuel Chidi</p>
        </Card>
      </Band>

      <Band id="links" label="Read more" title="Links">
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line text-sm">
          {[
            { href: "/", label: "The live app", external: false },
            { href: GITHUB, label: "Code and README, with a 96-second demo video", external: true },
            { href: "/stats", label: "Live usage, with a transaction for every payment", external: false },
            { href: "/blog/how-we-built-cheques", label: "How NimBill cheques stay non-custodial", external: false },
            { href: "/docs", label: "Developer docs", external: false },
            { href: "https://www.npmjs.com/package/nimbill-mcp", label: "nimbill-mcp on npm", external: true },
          ].map((l) => (
            <li key={l.href}>
              {l.external ? (
                <a href={l.href} target="_blank" rel="noreferrer" className="flex items-center justify-between p-4 hover:bg-subtle">
                  {l.label} <span aria-hidden>↗</span>
                </a>
              ) : (
                <Link href={l.href} className="flex items-center justify-between p-4 hover:bg-subtle">
                  {l.label} <span aria-hidden>→</span>
                </Link>
              )}
            </li>
          ))}
        </ul>
        <p className="mt-6 leading-relaxed text-ink-soft">
          Thank you for reading. Questions are welcome in the forum thread, and I&apos;m happy to change the scope or milestones if the
          Council sees it differently.
        </p>
      </Band>
    </>
  );
}
