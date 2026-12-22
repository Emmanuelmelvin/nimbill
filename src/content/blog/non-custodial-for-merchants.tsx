import Link from "next/link";
import { Notice } from "@/components/site/SiteShell";
import { CoinText } from "@/components/ui";

/** Body of "Non-custodial, in plain words: what it means for your money". Rendered inside the blog's <Prose> column. */
export default function NonCustodialForMerchants() {
  return (
    <>
      <p>
        If you run a small business, you&apos;ve probably had this week at least once. A payment app decides your account needs
        &quot;review&quot;. Your balance is still on the screen, but you can&apos;t touch it. Rent is due, a supplier is waiting, and the
        only thing you can do is send another message to a support inbox and wait.
      </p>
      <p>
        That isn&apos;t bad luck. It&apos;s what happens when someone else holds your money. Every time we write about NimBill, we say it is{" "}
        <strong>non-custodial</strong> and that it <strong>never holds your money</strong>. Those words are easy to skim past, so this post
        is about what they actually mean for a shop owner or a freelancer: where your money is, who can touch it, and what changes in your
        day.
      </p>

      <h2 id="custody">Custody, in one sentence</h2>
      <p>
        Whoever holds the keys to the money has custody of it. A bank has custody of what&apos;s in your account. Most payment apps have
        custody of your balance: the money sits in their account, and the number on your screen is their promise to pay it out to you later,
        on their schedule and under their rules.
      </p>
      <p>
        <CoinText>
          NimBill works differently. There is <strong>no NimBill balance</strong>. When your client pays, the money goes from their wallet
          straight to yours. NIM lands in the Nimiq wallet you sign in with. USDT, if you accept it, lands in the Polygon address you saved
          in Settings. At no point does it pass through an account of ours, because we don&apos;t have one for it to pass through.
        </CoinText>
      </p>

      <h2 id="what-we-do">So what does NimBill actually do?</h2>
      <p>If NimBill doesn&apos;t hold the money, it&apos;s fair to ask what it&apos;s for. It does the paperwork around a payment:</p>
      <ul>
        <li>
          <strong>It writes the invoice.</strong> You price the job in Naira, Shillings, Cedis, Euros or any of 19 currencies, and share one
          link or QR code.
        </li>
        <li>
          <strong>It works out the price.</strong> When your client taps Get price, NimBill locks the amount in NIM or USDT for five
          minutes, rounded up, so you never receive less than you asked for.
        </li>
        <li>
          <strong>It checks the payment.</strong> Before an invoice is marked paid, NimBill reads the transaction from the blockchain and
          checks that it went to your wallet, for the right amount, for this invoice.
        </li>
        <li>
          <strong>It keeps the records.</strong> Receipts for both sides with the rate used and a link to the transaction, your earnings,
          reminders for late payers, and a CSV for your accountant.
        </li>
      </ul>
      <p>
        Think of NimBill as a very organised assistant who writes your invoices and watches your wallet for you, but has never been given a
        key to it.
      </p>

      <h2 id="day-to-day">What it changes in your day</h2>
      <p>Here&apos;s what &quot;we never hold your money&quot; means in practice:</p>
      <ul>
        <li>
          <strong>No payout to wait for.</strong> There&apos;s no &quot;available in 3 to 5 business days&quot; and no minimum before you
          can cash out. When the payment is made, it&apos;s already in your wallet.
        </li>
        <li>
          <strong>Nobody can freeze it.</strong> NimBill can&apos;t put your money on hold, because it never has your money. What&apos;s in
          your wallet is yours to spend, save or move, whatever happens to us.
        </li>
        <li>
          <strong>If NimBill goes down, you still get paid.</strong> A payment goes from your client&apos;s wallet to yours whether or not
          our servers are up. The only thing that waits is the invoice being marked paid: when NimBill is back, it finds the payment by the
          invoice reference it carries and catches up.
        </li>
        <li>
          <strong>There&apos;s no pile of money to steal.</strong> A hacked payment company can lose every customer&apos;s balance at once.
          NimBill has no balances to lose. Even the secret an online store uses with us can only create invoices that pay that store.
        </li>
        <li>
          <strong>Gift cards work the same way.</strong> When someone buys one of your <Link href="/blog/gift-cards">gift cards</Link>, the
          money goes to your wallet that moment. NimBill only keeps the record of what&apos;s left on the card.
        </li>
      </ul>

      <h2 id="trade-offs">What it asks of you</h2>
      <p>
        Holding your own money is freedom, and it comes with a few responsibilities that a bank would otherwise carry for you. We&apos;d
        rather you hear them from us now than discover them later:
      </p>
      <ul>
        <li>
          <strong>Your wallet is yours to look after.</strong> Keep the backup your wallet asks you to write down somewhere safe. NimBill
          never has your keys, so if you lose them, we can&apos;t get your money back for you.
        </li>
        <li>
          <strong>Payments are final.</strong> A blockchain payment can&apos;t be reversed, by us or anyone else. If you need to refund a
          customer, you send the refund yourself, like any other payment.
        </li>
        <li>
          <strong>Mistakes land with you, not with us.</strong> If a client pays too little, too late or twice, that money is already in
          your wallet. NimBill can&apos;t send it back for you, so you and your client sort it out together.
        </li>
        <li>
          <strong>Pick the coin that suits you.</strong> NIM is the default. If you&apos;d rather hold dollars, add a Polygon address and
          you can be paid in USDT instead.
        </li>
      </ul>
      <Notice title="Why we built it this way">
        <p>
          We could have made NimBill hold balances. Plenty of apps do, and it would make a few things easier for us. But it would also make
          us the weak point: the thing that can freeze, lose or be forced to hold back your money. Leaving the money with you is simpler,
          safer, and it means there&apos;s no balance here to lose, freeze or withdraw.
        </p>
      </Notice>

      <h2 id="check">Don&apos;t take our word for it</h2>
      <p>
        <CoinText>
          The best part of non-custodial is that you don&apos;t have to trust us. You can check. Every receipt links to its transaction on
          the Nimiq or Polygon blockchain, so you can see with your own eyes that it went from your client&apos;s wallet to yours. Our{" "}
          <Link href="/stats">stats page</Link> does the same for every paid invoice. And NimBill&apos;s{" "}
          <a href="https://github.com/Emmanuelmelvin/nimbill">code is open source</a>, so anyone can read exactly what our server does.
        </CoinText>
      </p>
      <p>
        If you want to see how far this idea goes, read <Link href="/blog/how-we-built-cheques">how we built non-custodial cheques</Link>,
        where money sits inside a shareable link and we still can&apos;t touch it. Or just send your next invoice and watch the money land
        in your own wallet. NimBill is free to use. Questions? Find me on <a href="https://x.com/mercichidi">X</a>.
      </p>
    </>
  );
}
