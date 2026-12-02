import Link from "next/link";
import { GiftCardArt, GiftTag } from "@/components/GiftCardArt";
import { Notice } from "@/components/site/SiteShell";
import { CoinText } from "@/components/ui";

/** Body of "Gift cards and prepaid balances for your business". Rendered inside the blog's <Prose> column. */
export default function GiftCards() {
  return (
    <>
      <p>
        Walk into any supermarket and there is a rack of gift cards by the till: phones, shoes, coffee, games. Big brands have sold them for
        years because they work. Someone pays today, someone else gets a present, and the shop gets a customer who comes back.
      </p>
      <p>
        The hair salon down the road, the designer you hire every month and the small online store never had that. Gift card systems cost
        money, need a card printer or a bank, and are built for chains. Starting today, <strong>any business on NimBill can sell its own
        gift cards</strong>, and take money in advance from its regular clients, from the same page it already uses to get paid.
      </p>

      <div className="not-prose my-10 grid gap-x-6 gap-y-2 sm:grid-cols-2">
        <GiftCardArt
          kind="gift_card"
          merchantName="Lola's Kitchen"
          currency="NGN"
          amount="20000"
          balance="20000"
          last4="7KQ2"
          holder="Amaka"
          design="gold"
        />
        <GiftCardArt
          kind="gift_card"
          merchantName="Studio Kibo"
          currency="EUR"
          amount="50"
          balance="32.50"
          last4="M4XP"
          design="ocean"
        />
        <GiftCardArt kind="gift_card" merchantName="Fade & Co. Barbers" currency="KES" amount="3000" balance="3000" last4="H9TD" design="berry" />
        <GiftCardArt
          kind="prepaid"
          merchantName="Ada Design"
          currency="USD"
          amount="1500"
          balance="900"
          last4="2RWB"
          holder="Acme Ltd"
        />
      </div>

      <h2 id="three-ways">Three ways to use it</h2>
      <ol>
        <li>
          <strong>Sell gift cards on your page.</strong> Add a product, tick <strong>This is a gift card</strong>, set the price and pick a
          design. Visitors buy it like anything else you sell. They can add the name of the person it&apos;s for and a short note.
        </li>
        <li>
          <strong>Make one yourself.</strong> Under <strong>Board → Gift cards</strong>, tap <strong>Make a gift card</strong>. Use it for
          a giveaway, a thank-you to a loyal customer, or to sell for cash at your counter. It works the moment it&apos;s made.
        </li>
        <li>
          <strong>Take money in advance.</strong> A <strong>prepaid balance</strong> is for clients you bill again and again. They pay an
          amount up front, and every new invoice you send them is paid from it first. You both see what&apos;s left.
        </li>
      </ol>

      <h2 id="buying">Buying and giving a gift card</h2>
      <p>
        <CoinText>
          The buyer pays in NIM or USDT, straight to the business, at the live rate. As soon as the payment lands, the invoice page turns
          into the gift card itself: the card, its code, and buttons to send it by WhatsApp, copy a link, or show a QR code to scan.
        </CoinText>
      </p>
      <div className="not-prose my-8 max-w-md">
        <GiftTag to="Amaka" message="Happy birthday! Dinner is on me this time." from="Tunde" />
      </div>
      <p>
        The person who receives it doesn&apos;t need an account or the app. The link opens a balance page that shows what&apos;s on the card,
        what it has been spent on, and a button to the business&apos;s page.
      </p>

      <h2 id="spending">Spending it, all at once or bit by bit</h2>
      <p>
        On any invoice from that business, the payer taps <strong>Have a gift card?</strong> and types the code. The card takes off as much
        as it can. If it covers everything, the invoice is paid on the spot. If not, the rest is paid in NIM or USDT as usual, and the
        receipt shows both parts.
      </p>
      <p>
        <strong>The value is fixed in your currency.</strong> A ₦20,000 card is worth ₦20,000 whether the price of NIM goes up or down
        between the day it was bought and the day it&apos;s spent. And it never expires.
      </p>

      <h2 id="prepaid">Prepaid balances for regular clients</h2>
      <p>
        Freelancers and agencies often work on a retainer: the client pays at the start of the month, and the work is billed against it.
        Until now that meant a spreadsheet. On NimBill, open <strong>Gift cards → Prepaid balances</strong>, enter the client and the amount,
        and we make the invoice for you.
      </p>
      <p>
        Once it&apos;s paid, every new invoice you send that client, in the same currency, is paid from the balance first. That includes
        recurring invoices. The email they get says how much came from the balance and what&apos;s left to pay, if anything. If you&apos;d
        rather bill one invoice in full, take the balance off that invoice with one tap and the money goes back on.
      </p>

      <h2 id="safe">How we kept it safe</h2>
      <ul>
        <li>
          <strong>NimBill never holds the money.</strong> When someone buys a gift card, the payment goes straight to the business&apos;s own
          wallet, like every NimBill payment. The card is a record of what the business owes in goods or work, not money sitting with us.
          That&apos;s also why spending a card moves no coins at all.
        </li>
        <li>
          <strong>Codes are long and hard to guess.</strong> Every code has 16 random characters. We store them scrambled, and we limit how
          many codes one person can try in a minute.
        </li>
        <li>
          <strong>A card can&apos;t be spent twice.</strong> If two people try to use the same card at the same moment, only one of them gets
          the balance. The other sees how much is really left.
        </li>
        <li>
          <strong>Nothing gets lost.</strong> If an invoice a card was put on is cancelled, expires, or the payer takes the card off, the
          money goes straight back onto the card.
        </li>
        <li>
          <strong>Your earnings count once.</strong> The money comes in when a card is bought. When it&apos;s spent later, your earnings and
          exports don&apos;t count it again.
        </li>
      </ul>

      <Notice title="Treat the code like cash">
        <p>Anyone who has the code or the link can spend the balance. Share it only with the person it&apos;s for.</p>
      </Notice>

      <h2 id="developers">For stores and AI agents</h2>
      <p>
        Stores using <Link href="/blog/pay-with-nimbill">Pay with NimBill</Link> get a new webhook, <code>invoice.gift_card_used</code>,
        when a card goes on one of their invoices. Every invoice now carries <code>giftCard</code> and <code>amountDue</code>, and an
        invoice a card paid in full arrives as <code>invoice.paid</code> with no blockchain transaction. The details are in the{" "}
        <Link href="/docs/webhooks/receive">webhook docs</Link>.
      </p>
      <p>
        The NimBill <Link href="/ai">MCP server</Link> has four new tools, so an assistant can make a gift card, check one, put one on an
        invoice and list them for you: <code>create_gift_card</code>, <code>check_gift_card</code>, <code>use_gift_card</code> and{" "}
        <code>list_gift_cards</code>.
      </p>

      <h2 id="next">What&apos;s next</h2>
      <p>
        This first version keeps things simple on purpose. Cards can&apos;t be refunded to a wallet yet, they don&apos;t expire, and there
        are no loyalty points. Tell us what your customers ask for, and we&apos;ll build from there.
      </p>
      <p>
        Ready to try it? <Link href="/board/products/new">Add a gift card to your page</Link>, or{" "}
        <Link href="/board/gift-cards">make your first one</Link>.
      </p>
    </>
  );
}
