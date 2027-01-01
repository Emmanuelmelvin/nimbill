import Link from "next/link";
import { Notice } from "@/components/site/SiteShell";
import { CoinText } from "@/components/ui";

const FORUM_THREAD =
  "https://forum.nimiq.community/t/nimbill-getting-freelancers-and-ai-agents-paid-in-nim-funding-proposal-4-750-usd/2744";

/** Body of "Our New Year's resolution: turning NIM into naira and other local currencies". Rendered inside the blog's <Prose> column. */
export default function NimToLocalCurrency() {
  return (
    <>
      <p>Happy New Year from NimBill!</p>
      <p>
        <CoinText>
          I&apos;ve been talking about NimBill with the people around me, and those conversations made one thing clear. The biggest
          challenge in building NimBill is turning NIM into naira, and into the other local currencies people live on.
        </CoinText>
      </p>
      <p>
        <CoinText>
          So that&apos;s our New Year&apos;s resolution. <strong>We want to build the step from NIM to local currency</strong>, and not only
          as a feature inside NimBill. We want to release it as an API too, so other builders can use it in their own apps.
        </CoinText>
      </p>

      <h2 id="missing-step">The missing step</h2>
      <p>
        <CoinText>
          NimBill already takes care of getting paid. You write an invoice in naira, shillings, cedis or any of 19 currencies and share one
          link. Your client pays in NIM, or in USDT if you prefer dollars, and the money goes straight to your own wallet.
        </CoinText>
      </p>
      <p>
        <CoinText>
          But rent, food and mobile data are paid for in naira, not in NIM. NimBill can price your invoice in your own currency, but it
          can&apos;t yet put that currency in your bank account. For a freelancer in Lagos, that last step matters as much as the payment
          itself.
        </CoinText>
      </p>

      <h2 id="what-we-want-to-build">What we want to build</h2>
      <ol>
        <li>
          <strong>Inside NimBill.</strong> You get paid for your work, and when you need naira or your own local currency, you can change
          your NIM without leaving the app.
        </li>
        <li>
          <strong>As an API for other builders.</strong> An API is a way for one app to use a service that another app provides. Anyone
          building with NIM could add the same step to their own product, without having to build it from scratch.
        </li>
      </ol>
      <p>
        The second part matters to us as much as the first. If you&apos;re building something where people earn or receive NIM, your users
        may well need this step too. We&apos;d rather solve it once and share it.
      </p>
      <Notice title="This is a plan, not a feature yet">
        <p>
          NimBill can&apos;t turn NIM into naira or any other local currency today, and there&apos;s no API for it yet. In the app, cashing
          out to a bank or mobile money is marked &ldquo;coming soon&rdquo;.
        </p>
      </Notice>

      <h2 id="waiting-on">What we&apos;re waiting on</h2>
      <p>
        We&apos;re waiting on a few things before we start building. One of them is our funding proposal to the Nimiq Community Council,
        which I posted on 20 December. It&apos;s still under review.
      </p>
      <p>
        We want to be clear about what that proposal covers. It asks for six months of support to keep NimBill running, improve it and put
        it in the hands of real businesses. It doesn&apos;t ask the Council to pay for currency conversion. As the proposal says, cashing
        out to banks or mobile money would be a separate project, done through a licensed partner.
      </p>
      <p>So we don&apos;t have a launch date to share today. When there&apos;s real progress, we&apos;ll write about it here.</p>

      <h2 id="excited">Why we&apos;re so excited</h2>
      <p>
        <CoinText>
          We started NimBill so that people could do work for anyone, anywhere, and get paid for it. Being able to spend that money at home,
          in the currency you use every day, is what would make it complete. And if other builders can offer the same thing, it can help far
          more people than NimBill could reach alone. We&apos;re super excited to get started.
        </CoinText>
      </p>

      <h2 id="follow">Come and help us shape it</h2>
      <p>
        <CoinText>
          Do you get paid in NIM and need it in your own currency? Are you a builder who would use this API? Tell me on{" "}
          <a href="https://x.com/mercichidi">X</a> which currency you need and how you&apos;d use it. You can also read{" "}
          <Link href="/proposal">our funding proposal</Link> and join the <a href={FORUM_THREAD}>discussion on the Nimiq forum</a>.
        </CoinText>
      </p>
      <p>Here&apos;s to a year of getting paid, and being able to spend it where you live.</p>
    </>
  );
}
