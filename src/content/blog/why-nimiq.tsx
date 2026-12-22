import Link from "next/link";
import { Notice } from "@/components/site/SiteShell";
import { CoinText } from "@/components/ui";

const FORUM_THREAD =
  "https://forum.nimiq.community/t/nimbill-getting-freelancers-and-ai-agents-paid-in-nim-funding-proposal-4-750-usd/2744";

/** Body of "Why we're building NimBill on Nimiq". Rendered inside the blog's <Prose> column. */
export default function WhyNimiq() {
  return (
    <>
      <p>
        <CoinText>
          The question we hear most often is a fair one: <em>why Nimiq?</em> There are bigger chains, louder chains, and chains with more
          money flowing through them. If you only want people to move crypto from one place to another, almost any of them will do.
        </CoinText>
      </p>
      <p>
        But that was never the job. NimBill is for a freelancer in Lagos, Nairobi or Accra who has just finished work for a client abroad
        and wants to be paid for it: today, in full, without a week of waiting and a slice lost to fees and exchange rates. The client
        isn&apos;t a crypto person. They just want to pay a bill. Once you start from those two people, the choice of chain looks very
        different.
      </p>
      <p>
        This seemed like a good moment to write the reasons down. A few days ago I posted a funding proposal for NimBill to the Nimiq
        Community Council, and while it&apos;s under review, here&apos;s the case for Nimiq, and what we want to do next.
      </p>

      <h2 id="wallet">A wallet that ordinary people can actually use</h2>
      <p>
        <CoinText>
          Most of what makes crypto payments hard isn&apos;t the blockchain. It&apos;s the wallet. Seed phrases, gas tokens, network
          pickers, addresses that look like line noise. <a href="https://nimiq.com/nimiq-pay">Nimiq Pay</a> hides almost all of that, and it
          lets small apps like NimBill live inside it as mini apps. That changes three things for us:
        </CoinText>
      </p>
      <ul>
        <li>
          <strong>No passwords.</strong> You sign in to NimBill by approving a message in your Nimiq wallet. There&apos;s no account to
          create, no password to forget, and no password for us to leak.
        </li>
        <li>
          <strong>Paying is a few taps.</strong> Your client opens one link, taps <strong>Get price</strong>, and approves the payment in
          the wallet they&apos;re already holding. No account with us, no address to copy.
        </li>
        <li>
          <strong>Staking is right there.</strong> After a NIM payment comes in, you can stake it with a validator pool you pick, in one
          tap, without leaving the app.
        </li>
      </ul>

      <h2 id="memo">Every payment carries its invoice</h2>
      <p>
        <CoinText>
          The most important reason is a small technical one. A NIM payment can carry data, and every NimBill payment carries the
          invoice&apos;s reference inside the transaction itself. That one detail is what the whole product stands on.
        </CoinText>
      </p>
      <p>
        <CoinText>
          It means NimBill doesn&apos;t have to take anyone&apos;s word that an invoice was paid. Before an invoice is marked paid, our
          server reads the transaction from the Nimiq blockchain and checks the recipient, the amount and the reference. It means a payment
          can&apos;t be confused with another one, and each transaction pays exactly one invoice. And it means that if a client closes the
          app halfway, or NimBill itself is offline for a while, nothing is lost: the money has already gone straight to the
          freelancer&apos;s wallet, and when NimBill catches up it finds the payment by its reference and marks the invoice paid.
        </CoinText>
      </p>
      <p>
        That&apos;s also why NimBill never needs to hold anyone&apos;s money. We create the invoice and the price quote, and then we read
        the chain. The money itself only ever moves between the client&apos;s wallet and the freelancer&apos;s.
      </p>

      <h2 id="more-than-payments">More than a payment rail</h2>
      <p>
        <CoinText>
          Building on Nimiq has also let us do things that would be awkward elsewhere. <Link href="/cheques">NimBill Cheques</Link> put NIM
          inside a link you can drop in a chat, held by a two-key wallet on the Nimiq chain that NimBill can&apos;t open on its own. We
          wrote up how that works in <Link href="/blog/how-we-built-cheques">How we built non-custodial cheques on Nimiq</Link>. Sending
          money to another NimBill user by @tag is checked on the Nimiq chain just like an invoice. And everything is open to programs too:
          stores use <Link href="/docs/webhooks">Pay with NimBill</Link>, and AI agents can get their own NIM wallet with spending limits
          through <a href="https://www.npmjs.com/package/nimbill-mcp">nimbill-mcp</a>.
        </CoinText>
      </p>

      <h2 id="roadmap-fit">It fits where Nimiq is heading</h2>
      <p>
        Nimiq has published an App Roadmap, and several of its milestones describe things NimBill already does in some form. We don&apos;t
        claim to be the official answer to any of them. We&apos;d like NimBill to be an open, working test case the Foundation can learn
        from, test its plans against, or borrow code from:
      </p>
      <ul>
        <li>
          <strong>Bc.4, payment request links:</strong> invoices priced in your currency, a locked rate, links and QR codes, receipts and
          store webhooks.
        </li>
        <li>
          <strong>Bc.5, cashlinks:</strong> NIM cheques as a link, or locked to one @tag, that the writer can always take back.
        </li>
        <li>
          <strong>Ah.4, agentic payments:</strong> nimbill-mcp gives an AI agent its own wallet with limits its owner sets, and it&apos;s
          live on npm.
        </li>
        <li>
          <strong>Bg.6, a non-crypto audience:</strong> freelancers in emerging markets, pricing in Naira, Shillings and Cedis, and sharing
          invoices over WhatsApp.
        </li>
      </ul>

      <h2 id="honest">Where NimBill stands today</h2>
      <p>
        NimBill is built, live and open source under the MIT license. Invoices with reminders and PDF receipts, a public pay board with
        products and gift cards, scheduled and repeating invoices, cheques, staking, Pay with NimBill for stores, and the MCP wallet all
        work today. Freelancers who would rather hold dollars can choose to be paid in USDT on Polygon instead.
      </p>
      <p>
        <CoinText>
          But we want to be straight about one thing. Our <Link href="/stats">stats page</Link> links every paid invoice to its transaction
          on the blockchain, and most of the payments on it so far are my own tests. The product is ready. Real, repeated use by real
          businesses is what&apos;s missing, and that&apos;s exactly what the next six months are about.
        </CoinText>
      </p>

      <h2 id="next">What we want to do next</h2>
      <p>
        <CoinText>
          The proposal asks the Council for 4,750 USD, paid in NIM over six months in three parts. If the Council and Team Nimiq approve it,
          work starts in January 2027, or as soon as it&apos;s approved, and runs for six months. Each part is tied to a milestone that
          anyone can check in public:
        </CoinText>
      </p>
      <ol>
        <li>
          <strong>Ready for real businesses (months 1 and 2).</strong> A trust page that says in plain words what NimBill&apos;s server
          does, what it can&apos;t do, and what still works if NimBill goes offline. Safer cheques. Invoices that show a payment the moment
          it&apos;s seen, then mark it confirmed once it&apos;s final. French, Portuguese and Swahili, reviewed by native speakers. A stats
          page that counts only payments from someone else&apos;s wallet. And a bug bounty, paid in NIM, for real security bugs.
        </li>
        <li>
          <strong>Real use (months 3 and 4).</strong> At least 15 businesses, each paid at least one invoice from a wallet that isn&apos;t
          their own, and at least 75 paid invoices settled in NIM, every one linked on the stats page. Plus monthly usage reports and
          feedback for the Bc.4 and Bc.5 discussions, based on what those businesses actually ran into.
        </li>
        <li>
          <strong>Report back (months 5 and 6).</strong> Two more monthly reports, a write-up on how AI agents really used the MCP wallet,
          and a final report on what worked, what didn&apos;t, and every number behind it. Everything stays live and open source after the
          grant ends.
        </li>
      </ol>
      <Notice title="What the grant doesn't pay for">
        <p>
          The proposal pays for no exchange, swap, custody or money-transfer work, and none of the Polygon or cross-chain features. Its job
          is narrow on purpose: NIM payments for real work, on the Nimiq chain.
        </p>
      </Notice>
      <p>
        <CoinText>
          Most ways of bringing people to a new coin start with games or rewards. We think there&apos;s a sturdier way: people who get paid
          in NIM for work they would do anyway, and clients who get a wallet because they have a bill to pay. Both have a reason to come
          back every month.
        </CoinText>
      </p>

      <h2 id="follow">Follow along</h2>
      <p>
        The whole proposal, with the budget, milestones and risks, is on <Link href="/proposal">our proposal page</Link>, and the discussion
        is in the <a href={FORUM_THREAD}>thread on the Nimiq forum</a>. Questions and pushback are welcome there, or find me on{" "}
        <a href="https://x.com/mercichidi">X</a>.
      </p>
    </>
  );
}
