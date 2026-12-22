import Link from "next/link";
import { Code, Notice } from "@/components/site/SiteShell";

const ENV = `NIMBILL_URL=https://nimbill.mblob.me
NIMBILL_TAG=ada                    # your tag, without @nimbill
NIMBILL_WEBHOOK_SECRET=whsec_…     # from Settings → Webhooks, shown once
SHOP_URL=https://shop.example.com  # the same address you saved as Store address`;

const SIGN = `// nimbill.js: the only NimBill code your store needs. No SDK, just Node's crypto.
import { createHmac, timingSafeEqual } from "node:crypto";

const SECRET = process.env.NIMBILL_WEBHOOK_SECRET;

/** The NimBill-Signature header for a body you are about to send. */
export function sign(body) {
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac("sha256", SECRET).update(\`\${t}.\${body}\`).digest("hex");
  return \`t=\${t},v1=\${v1}\`;
}

/** True if a webhook really came from NimBill. rawBody is the body exactly as it arrived. */
export function verify(header = "", rawBody) {
  const t = Number(/(?:^|,)t=(\\d+)/.exec(header)?.[1]);
  if (!t || Math.abs(Date.now() / 1000 - t) > 300) return false; // missing, or more than 5 minutes off
  const expected = createHmac("sha256", SECRET).update(\`\${t}.\${rawBody}\`).digest();
  // After you rotate the secret, webhooks carry one v1 per valid secret: accept any match.
  return [...header.matchAll(/v1=([0-9a-f]{64})/g)].some((m) => timingSafeEqual(expected, Buffer.from(m[1], "hex")));
}`;

const CHECKOUT = `// server.js
import express from "express";
import { sign, verify } from "./nimbill.js";

const { NIMBILL_URL, NIMBILL_TAG, SHOP_URL } = process.env;
const app = express();

// A stand-in for your database: orders by id, and the webhook events already handled.
const orders = new Map();
const handled = new Set();

app.post("/checkout", express.json(), async (req, res) => {
  const order = {
    id: \`order_\${Date.now()}\`,
    customer: req.body.name,
    total: 25,
    currency: "USD",
    status: "awaiting_payment",
  };

  // Serialize once, sign that string, and send exactly that string.
  const body = JSON.stringify({
    payerName: order.customer,
    amount: order.total,
    currency: order.currency,
    description: \`Order \${order.id}\`,
    reference: order.id, // your own label, sent back in webhooks
    returnUrl: \`\${SHOP_URL}/orders/\${order.id}\`, // must be on your saved Store address
    expiresInMinutes: 60, // release the stock after an hour if nobody pays
  });

  const r = await fetch(\`\${NIMBILL_URL}/api/pay/\${NIMBILL_TAG}/invoices\`, {
    method: "POST",
    headers: { "content-type": "application/json", "nimbill-signature": sign(body) },
    body,
  });
  const json = await r.json();
  if (!r.ok) return res.status(502).json({ error: json.error.message });

  order.nimbillInvoiceId = json.invoice.id; // webhooks are matched on this
  orders.set(order.id, order);
  res.json({ payUrl: \`\${NIMBILL_URL}/i/\${json.invoice.id}\` }); // send the customer here
});`;

const WEBHOOK = `// The raw body: the signature covers the exact bytes, so don't let a JSON parser touch it first.
app.post("/nimbill/webhook", express.raw({ type: "application/json" }), (req, res) => {
  const raw = req.body.toString("utf8");
  if (!verify(req.get("nimbill-signature"), raw)) return res.sendStatus(400);

  const event = JSON.parse(raw);
  if (handled.has(event.id)) return res.sendStatus(200); // a retry you already handled
  handled.add(event.id);
  if (event.test) return res.sendStatus(200); // "Send test event": never fulfil these

  const invoice = event.data.invoice;
  const order = [...orders.values()].find((o) => o.nimbillInvoiceId === invoice.id);
  if (!order) return res.sendStatus(200); // not one of ours: say thanks and move on

  if (event.type === "invoice.paid") {
    if (Number(invoice.total) === order.total && invoice.currency === order.currency) {
      order.status = "paid";
      order.txHash = invoice.payment?.txHash ?? null; // null when a gift card covered it all
    } else {
      order.status = "needs_review";
    }
  }
  if (event.type === "invoice.expired") order.status = "cancelled"; // put the stock back
  if (event.type === "invoice.payment_issue") order.status = "needs_review"; // too little, too late, or twice

  res.sendStatus(200); // answer within 10 seconds; send emails and ship afterwards
});

app.listen(3000);`;

/** Body of "From an empty store to a paid order: a Pay with NimBill tutorial". Rendered inside the blog's <Prose> column. */
export default function StoreToPaidOrder() {
  return (
    <>
      <p>
        When we <Link href="/blog/pay-with-nimbill">introduced Pay with NimBill</Link>, we explained what it does: your store creates an
        invoice on your NimBill board, the customer pays it from their own wallet, and NimBill tells your store the moment the money has
        landed. This post is the hands-on half. We&apos;ll take a store that has never heard of NimBill and walk it all the way to its first
        paid order, with every line of code you need.
      </p>
      <p>
        The example is a small Node.js server with Express, because it&apos;s short and easy to read. Nothing in it is specific to Node:
        it&apos;s one HTTP request out and one HTTP request in, both signed with the same secret. The{" "}
        <Link href="/docs/webhooks/create">docs</Link> have the same code in Python and PHP.
      </p>

      <h2 id="what-you-need">What you need before you start</h2>
      <ul>
        <li>
          <strong>Nimiq Pay</strong> on your phone, to sign in to NimBill. There&apos;s no password to create: you sign in by approving a
          message in your wallet.
        </li>
        <li>
          <strong>A server that can be reached over https.</strong> NimBill refuses webhook URLs on private or local addresses, so while you
          build, put your laptop behind a tunnel and use its public https address.
        </li>
        <li>
          <strong>Ten minutes.</strong> That&apos;s honestly about it.
        </li>
      </ul>

      <h2 id="step-1">Step 1: claim your tag</h2>
      <p>
        Open NimBill in Nimiq Pay, sign in, and claim a tag such as <strong>ada@nimbill</strong>. Your tag is the address of your board,{" "}
        <code>/pay/ada</code>, and it&apos;s where your store will create invoices. Payments in NIM go to the wallet you signed in with. If
        you also want to accept USDT, add a Polygon address in Settings, and customers will be able to pick either coin.
      </p>
      <p>
        One switch matters for a store. Our checkout below sends an amount, like 25 USD, rather than one of your board&apos;s products, so
        open <strong>Board</strong> and turn on <strong>open amounts</strong>. (If you&apos;d rather sell fixed products, send a{" "}
        <code>productId</code> instead of an amount and leave it off.)
      </p>

      <h2 id="step-2">Step 2: turn on webhooks and keep the secret safe</h2>
      <p>
        In NimBill, open <strong>Settings → Webhooks</strong>. It&apos;s tagged <em>For developers</em> and closed by default, so everyday
        invoicing never shows it. Fill in two fields:
      </p>
      <ul>
        <li>
          <strong>Webhook URL:</strong> where NimBill tells your server about payments, for example{" "}
          <code>https://shop.example.com/nimbill/webhook</code>. It must start with https, and redirects aren&apos;t followed, so give the
          final address.
        </li>
        <li>
          <strong>Store address:</strong> your shop&apos;s own address. After paying, customers can only be sent back to pages on it, so
          nobody can use your invoices to send people to another site.
        </li>
      </ul>
      <p>
        Save, and NimBill shows your webhook secret, starting with <code>whsec_</code>. <strong>It&apos;s shown only once</strong>, so copy
        it straight into your server&apos;s environment. Never put it in a web page or a mobile app.
      </p>
      <Code label=".env on your server">{ENV}</Code>
      <Notice title="Why one secret and no API key?">
        <p>
          The secret signs both directions: your store signs the invoices it creates, and NimBill signs every webhook it sends you. One
          thing to store, one thing to rotate. And because every payment goes straight to your wallet, the worst anyone could do with a
          leaked secret is create invoices that pay you. If that ever happens, make a new secret in Settings: the old one keeps working for
          24 hours, so your store can switch over without downtime.
        </p>
      </Notice>

      <h2 id="step-3">Step 3: two small helpers, sign and verify</h2>
      <p>
        Both directions use the same header, <code>NimBill-Signature: t=&lt;time&gt;,v1=&lt;signature&gt;</code>. The signature is an
        HMAC-SHA256 of the Unix time, a dot, and the exact body, keyed with your whole secret. NimBill refuses anything more than five
        minutes old, so a request someone captured can&apos;t be replayed later. Keep your server&apos;s clock in sync and it will never
        bother you.
      </p>
      <Code label="nimbill.js">{SIGN}</Code>
      <p>
        The one rule people trip over: <strong>sign the exact string you send</strong>, and{" "}
        <strong>verify the exact bytes you receive</strong>. If you parse JSON and turn it back into a string, the spacing or key order can
        change, and the signature no longer matches.
      </p>

      <h2 id="step-4">Step 4: create the invoice at checkout</h2>
      <p>
        When a customer picks &quot;Pay with NimBill&quot;, your server creates an invoice on your board. A signed request may add a few
        fields that anonymous visitors can&apos;t:
      </p>
      <ul>
        <li>
          <code>reference</code> and <code>metadata</code>: your own order details. They come back in every webhook and never appear on the
          public invoice page. <code>metadata</code> takes up to 20 keys, and its values are strings.
        </li>
        <li>
          <code>returnUrl</code>: where the customer lands after paying. It must be on the Store address you saved.
        </li>
        <li>
          <code>expiresInMinutes</code>: how long the invoice can be paid, from 15 minutes to 3 days. Leave it out and it&apos;s 24 hours.
        </li>
      </ul>
      <Code label="server.js · checkout">{CHECKOUT}</Code>
      <p>
        Save the <code>invoice.id</code> with your order. That&apos;s what webhooks are matched on. Then send the customer to{" "}
        <code>/i/&lt;invoice.id&gt;</code>. They see your name and the total in your currency, lock a price in NIM or USDT for five minutes,
        and pay from their own wallet. Once the payment is confirmed, a <strong>Back to</strong> button takes them to your{" "}
        <code>returnUrl</code>.
      </p>
      <p>
        If something is wrong, the answer tells you plainly. A signature that doesn&apos;t match is always an error, never quietly treated
        as an anonymous request, so a misconfigured store finds out on its very first try rather than missing webhooks for a week.
      </p>

      <h2 id="step-5">Step 5: receive the webhook</h2>
      <p>
        A customer coming back to your <code>returnUrl</code> is not proof of payment. Anyone can open a URL. The proof is the webhook.
        NimBill reads the transaction from the Nimiq or Polygon blockchain, checks the recipient, the amount and the memo, and only then
        sends your server an <code>invoice.paid</code> event. It keeps watching even if the customer closes the tab halfway through.
      </p>
      <Code label="server.js · webhook">{WEBHOOK}</Code>
      <p>Four habits keep this handler correct, and each is a line or two above:</p>
      <ol>
        <li>
          <strong>Verify first.</strong> Check the signature against the raw body before you read anything in it.
        </li>
        <li>
          <strong>Expect the same event twice.</strong> Delivery is at least once: if your answer gets lost, the event comes again with the
          same <code>id</code>. Remember the ids you&apos;ve handled and skip repeats.
        </li>
        <li>
          <strong>Match on the invoice id, then check the money.</strong> Anyone can create an unsigned invoice on a public board, and{" "}
          <code>reference</code> is only your own label. Find the order by the <code>invoice.id</code> you saved, and compare{" "}
          <code>total</code> and <code>currency</code> with the order before you ship.
        </li>
        <li>
          <strong>Answer fast.</strong> Reply with a 2xx within 10 seconds, then send emails and start fulfilment. A slow or failing answer
          is retried for about three days, with growing gaps between tries.
        </li>
      </ol>
      <p>
        The other two events are just as useful. <code>invoice.expired</code> means nobody paid in time and nobody can now, so you can put
        the stock back. NimBill waits until any payment started before the deadline has had its chance to land, so you&apos;ll never get{" "}
        <code>invoice.paid</code> after <code>invoice.expired</code> for the same invoice. <code>invoice.payment_issue</code> means NIM
        arrived for the order but didn&apos;t pay it: too little, too late, or a second payment. That money is already in your wallet, so
        it&apos;s a cue for a person to sort it out with the customer.
      </p>

      <h2 id="step-6">Step 6: test it, then take a real payment</h2>
      <ol>
        <li>
          In Settings → Webhooks, press <strong>Send test event</strong>. Your server gets a <code>webhook.test</code> with a made-up paid
          invoice and <code>test: true</code> within a few seconds. Open it under <strong>Recent events</strong> to see what your server
          answered and the exact body it was sent.
        </li>
        <li>
          Then do it for real: create a small order, a few cents, and pay it from Nimiq Pay. You&apos;ll get a genuine{" "}
          <code>invoice.paid</code>, and the money stays yours, because it went straight to your own wallet.
        </li>
      </ol>
      <p>
        That&apos;s the whole loop: a signed request out, a payment straight from your customer&apos;s wallet to yours, and a signed webhook
        back. Your first paid order.
      </p>

      <h2 id="go-live">Before you go live</h2>
      <ul>
        <li>The secret lives only on your server, never in the browser or an app.</li>
        <li>Your handler reads the raw body and verifies every signature.</li>
        <li>Event ids are stored, so repeats are skipped.</li>
        <li>Orders are matched on the saved invoice id, and the total and currency are checked.</li>
        <li>Stock stays reserved until you hear paid or expired, not just until the expiry time.</li>
        <li>Events you don&apos;t handle still get a 2xx, so they aren&apos;t retried.</li>
      </ul>
      <p>
        The full reference, with every field, error and rate limit, is in the docs: <Link href="/docs/webhooks">Pay with NimBill</Link>,{" "}
        <Link href="/docs/webhooks/create">Create a signed invoice</Link> and <Link href="/docs/webhooks/receive">Receive webhooks</Link>.
        Stuck somewhere? Find me on <a href="https://x.com/mercichidi">X</a>.
      </p>
    </>
  );
}
