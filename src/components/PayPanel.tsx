"use client";
import { QRCodeSVG } from "qrcode.react";
import { posthog } from "posthog-js";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Hex } from "viem";
import { api, type GiftCardPreview, type InvoiceGiftCard, type PublicInvoice } from "@/lib/client/api";
import { getNimiq, nimiqPaymentUri, useNimiq, walletErrorMessage } from "@/lib/client/nimiq";
import { polygonWallet } from "@/lib/client/wallet";
import { formatAsset, formatFiat } from "@/lib/currencies";
import { AppError, Errors } from "@/lib/errors";
import { MAX_TIP, PayerEmail } from "@/lib/schemas";
import { CurrencyLabel } from "./CurrencyIcon";
import { GiftTile } from "./GiftCardArt";
import { CoinLogo, PayFromOtherChain, savedPayinId } from "./PayFromOtherChain";
import {
  Alert,
  AnchorButton,
  Button,
  Card,
  CardHeader,
  CoinAmount,
  CoinText,
  CopyButton,
  Countdown,
  Eyebrow,
  Field,
  Input,
  Loader,
  OpenInNimiqPay,
  SegmentedControl,
  Spinner,
  TextButton,
} from "./ui";

type Asset = "NIM" | "USDT";
type Quote = { id: string; asset: Asset; amount: string; rate: string; tip: string; expiresAt: string; recipient: string; memo: string };
type Phase =
  | { k: "choose" }
  | { k: "quoting" }
  | { k: "quoted"; quote: Quote }
  | { k: "expired"; quote: Quote }
  | { k: "wallet"; quote: Quote }
  | { k: "verifying"; quote: Quote; hash: string | null; message: string };

// Drop-off analytics on the payer's side. Payers aren't NimBill users: no person profile in PostHog,
// and only short codes (never their email or wallet). Totals of what got paid come from the server.
const payerEvent = (event: string, props: Record<string, string | boolean>) =>
  posthog.capture(event, { ...props, $process_person_profile: false });

/** The payer's wallet didn't send: `cancelled` when they declined, otherwise the error's code. */
function trackWalletFailed(asset: Asset, e: unknown, cancelled: boolean) {
  const code = AppError.is(e) ? e.code : ((e as { type?: string } | null)?.type ?? "unknown");
  payerEvent("pay_wallet_failed", { asset, code, cancelled });
}

const ASSETS = [
  { value: "NIM", label: <CurrencyLabel code="NIM" /> },
  { value: "USDT", label: <CurrencyLabel code="USDT">USDT (Polygon)</CurrencyLabel> },
] as const;

// Tips are optional and go to the merchant in the same payment as the invoice.
const TIP_PERCENTS = [5, 10, 15] as const;
type TipChoice = "0" | `${(typeof TIP_PERCENTS)[number]}` | "custom";
const cents = (n: number) => Math.round(n * 100) / 100;

export function PayPanel({
  inv,
  onPaid,
  onChanged,
  giftCards = true,
  selfPreview,
}: {
  inv: PublicInvoice;
  onPaid: (inv: PublicInvoice, payerEmail?: string) => void;
  /** A gift card went on or came off: the invoice with its new amount due. */
  onChanged?: (inv: PublicInvoice) => void;
  /** Offer "Use a gift card" (not on an invoice that buys one). */
  giftCards?: boolean;
  selfPreview?: boolean;
}) {
  const { state } = useNimiq();
  const [asset, setAsset] = useState<Asset>("NIM");
  const [phase, setPhase] = useState<Phase>({ k: "choose" });
  const [error, setError] = useState<string | null>(null);
  const [external, setExternal] = useState(false);
  // "Pay from another chain" (PayFromOtherChain): opened by the client, or straight away when this
  // browser already started such a payment for this invoice.
  // (The panel only renders after the invoice loads in the browser, so reading storage here is safe.)
  const [otherChain, setOtherChain] = useState(() => inv.payFromOtherChains && !!savedPayinId(inv.id));
  const [tipChoice, setTipChoice] = useState<TipChoice>("0");
  const [customTip, setCustomTip] = useState("");
  const [payerEmail, setPayerEmail] = useState("");
  const cleanEmail = payerEmail.trim();
  const emailInvalid = cleanEmail.length > 0 && !PayerEmail.safeParse(cleanEmail).success;
  const total = Number(inv.total);
  const canTip = !inv.isDemo; // the sample invoice keeps to the basic flow
  const tip = !canTip ? 0 : tipChoice === "custom" ? cents(Number(customTip) || 0) : cents((total * Number(tipChoice)) / 100);
  const tipTooLarge = tip > MAX_TIP;
  const stopped = useRef(false);
  useEffect(() => {
    stopped.current = false;
    return () => {
      stopped.current = true;
    };
  }, []);
  useEffect(() => {
    if (selfPreview) return;
    payerEvent("pay_screen_viewed", {
      currency: inv.currency,
      accepts_usdt: !!inv.acceptsUsdt,
      other_chains: !!inv.payFromOtherChains,
      sample: !!inv.isDemo,
    });
  }, [inv.id, inv.currency, inv.acceptsUsdt, inv.payFromOtherChains, inv.isDemo, selfPreview]);
  /** The payer picked how to pay. */
  const chooseAsset = (a: Asset) => {
    setAsset(a);
    payerEvent("pay_asset_chosen", { asset: a });
  };

  const getQuote = useCallback(
    async (a: Asset) => {
      setError(null);
      setPhase({ k: "quoting" });
      try {
        const { quote } = await api<{ quote: Quote }>(`/api/invoices/${inv.id}/quote`, {
          body: { asset: a, tip, ...(cleanEmail && !emailInvalid ? { payerEmail: cleanEmail } : {}) },
        });
        setPhase({ k: "quoted", quote });
      } catch (e) {
        setError((e as Error).message);
        setPhase({ k: "choose" });
      }
    },
    [inv.id, tip, cleanEmail, emailInvalid],
  );

  const completePayment = useCallback(
    (paid: PublicInvoice, paymentAsset: Asset | "other_chain" | "gift_card") => {
      posthog.capture("pay_screen_completed", {
        currency: paid.currency,
        payment_asset: paymentAsset,
        $process_person_profile: false,
      });
      onPaid(paid, cleanEmail && !emailInvalid ? cleanEmail : undefined);
    },
    [onPaid, cleanEmail, emailInvalid],
  );

  /** Poll the server until the payment is verified on-chain (≈3 min max). */
  const watch = useCallback(
    async (quote: Quote, hash: string | null) => {
      setPhase({ k: "verifying", quote, hash, message: "Confirming your payment on the blockchain…" });
      for (let i = 0; i < 60 && !stopped.current; i++) {
        await new Promise((r) => setTimeout(r, i === 0 ? 1500 : 3000));
        try {
          if (hash) {
            const r = await api<{ status: string; message?: string; invoice?: PublicInvoice }>(`/api/invoices/${inv.id}/verify`, {
              body: {
                asset: quote.asset,
                txHash: hash,
                ...(cleanEmail && !emailInvalid ? { payerEmail: cleanEmail } : {}),
              },
            });
            if (r.status === "paid" && r.invoice) return completePayment(r.invoice, quote.asset);
            if (r.status === "rejected") {
              setError(r.message ?? "This payment could not be matched to the invoice.");
              return setPhase({ k: "choose" });
            }
            if (r.message) setPhase({ k: "verifying", quote, hash, message: r.message });
          } else {
            const r = await api<{ invoice: PublicInvoice }>(`/api/invoices/${inv.id}`);
            if (r.invoice.status === "paid") return completePayment(r.invoice, quote.asset);
          }
        } catch (e) {
          if (AppError.is(e) && e.code === "NOT_FOUND") return;
          // transient network error: keep trying
        }
      }
      setError(
        "We haven't seen the payment yet. If you sent it, it will show up here shortly — refresh this page in a minute. Don't pay twice.",
      );
      setPhase({ k: "choose" });
    },
    [inv.id, completePayment, cleanEmail, emailInvalid],
  );

  async function payNim(quote: Quote) {
    setError(null);
    setPhase({ k: "wallet", quote });
    try {
      const nimiq = await getNimiq();
      const hash = await nimiq.sendBasicTransactionWithData({ recipient: quote.recipient, value: Number(quote.amount), data: quote.memo });
      await watch(quote, hash);
    } catch (e) {
      const err = e as { type?: string };
      if (err?.type === "TRANSACTION_OUTCOME_UNKNOWN") return watch(quote, null);
      const msg = walletErrorMessage(e);
      trackWalletFailed("NIM", e, !msg);
      setError(msg ?? "Payment cancelled. You can try again whenever you're ready.");
      setPhase(Date.parse(quote.expiresAt) > Date.now() ? { k: "quoted", quote } : { k: "expired", quote });
    }
  }

  async function payUsdt(quote: Quote) {
    setError(null);
    setPhase({ k: "wallet", quote });
    try {
      const from = await polygonWallet.requestAccount();
      await polygonWallet.switchToPolygon();
      // Pre-flight checks so the user gets a clear message instead of a failed transaction.
      // A balance the wallet couldn't report (null) doesn't block the payment: the wallet checks again.
      const [usdtBal, polBal] = await Promise.all([polygonWallet.usdtBalance(from), polygonWallet.gasBalance(from)]);
      if (usdtBal !== null && usdtBal < BigInt(quote.amount))
        throw Errors.wallet(`Not enough USDT on Polygon. You need ${formatAsset(quote.amount, "USDT")}.`);
      if (polBal !== null && polBal === BigInt(0))
        throw Errors.wallet(
          "You need a little POL on Polygon to pay the network fee (a few cents). Add some POL and try again, or pay with NIM.",
        );
      const hash = await polygonWallet.sendUsdt(from, quote.recipient as Hex, BigInt(quote.amount));
      await watch(quote, hash);
    } catch (e) {
      const msg = walletErrorMessage(e);
      trackWalletFailed("USDT", e, !msg);
      setError(msg ?? "Payment cancelled. You can try again whenever you're ready.");
      setPhase(Date.parse(quote.expiresAt) > Date.now() ? { k: "quoted", quote } : { k: "expired", quote });
    }
  }

  const inWallet = state === "ready";
  // USDT is paid through Nimiq Pay's Polygon wallet, so other Nimiq wallets only get NIM.
  const canSwitch = inv.acceptsUsdt && !external;

  /** Swap the coin after a price was already locked: the old quote is dropped for a fresh one. */
  function switchAsset(a: Asset) {
    chooseAsset(a);
    void getQuote(a);
  }

  if (selfPreview) {
    return (
      <Alert kind="warn">
        This is how your client sees the invoice. You can&apos;t pay your own invoice — send the link to your client, or try the sample
        invoice from the home screen.
      </Alert>
    );
  }

  return (
    <Card className="space-y-4" aria-live="polite">
      <CardHeader title="Pay this invoice" />

      {otherChain && inv.payFromOtherChains ? (
        <PayFromOtherChain
          inv={inv}
          tip={tip}
          payerEmail={cleanEmail && !emailInvalid ? cleanEmail : undefined}
          blocked={tipTooLarge || emailInvalid}
          extras={
            <>
              {canTip && (
                <TipPicker
                  inv={inv}
                  choice={tipChoice}
                  onChoice={setTipChoice}
                  custom={customTip}
                  onCustom={setCustomTip}
                  tip={tip}
                  tooLarge={tipTooLarge}
                />
              )}
              <PayerEmailField value={payerEmail} onChange={setPayerEmail} invalid={emailInvalid} />
            </>
          }
          onPaid={(paid) => completePayment(paid, "other_chain")}
          onBack={() => setOtherChain(false)}
        />
      ) : phase.k === "choose" || phase.k === "quoting" ? (
        <>
          {(giftCards || inv.credit) && !inv.isDemo && (
            <GiftCardField
              inv={inv}
              canAdd={giftCards}
              onChanged={(next) => (next.status === "paid" ? completePayment(next, "gift_card") : onChanged?.(next))}
            />
          )}
          {canSwitch && (
            <SegmentedControl kind="radio" label="Pay with" size="md" block options={ASSETS} value={asset} onChange={chooseAsset} />
          )}
          {state === "checking" ? (
            <Loader compact />
          ) : inWallet || external ? (
            <>
              {canTip && (
                <TipPicker
                  inv={inv}
                  choice={tipChoice}
                  onChoice={setTipChoice}
                  custom={customTip}
                  onCustom={setCustomTip}
                  tip={tip}
                  tooLarge={tipTooLarge}
                />
              )}
              <PayerEmailField value={payerEmail} onChange={setPayerEmail} invalid={emailInvalid} />
              <Button
                size="lg"
                block
                loading={phase.k === "quoting"}
                disabled={tipTooLarge || emailInvalid}
                onClick={() => getQuote(external ? "NIM" : asset)}
              >
                Get price in {external ? "NIM" : asset}
              </Button>
            </>
          ) : (
            <>
              <PayerEmailField value={payerEmail} onChange={setPayerEmail} invalid={emailInvalid} />
              <OpenInNimiqPay text="Pay in a few taps with the Nimiq Pay wallet." />
              {inv.payFromOtherChains && (
                <div className="space-y-1.5">
                  <Button
                    variant="secondary"
                    block
                    onClick={() => {
                      setOtherChain(true);
                      payerEvent("pay_asset_chosen", { asset: "other_chain" });
                    }}
                  >
                    Pay from another chain or exchange
                  </Button>
                  <p className="flex items-center justify-center gap-2 text-xs text-muted">
                    {(["USDT", "USDC", "BTC", "ETH", "SOL", "BNB", "TRX"] as const).map((c) => (
                      <CoinLogo key={c} coin={c} className="h-4 w-4" />
                    ))}
                    <span>and more</span>
                  </p>
                </div>
              )}
              <TextButton className="w-full" onClick={() => setExternal(true)}>
                I use a different Nimiq wallet
              </TextButton>
            </>
          )}
          <p className="text-center text-xs text-muted">
            The price is converted from <CurrencyLabel code={inv.currency} className="gap-1" /> at the live rate and locked for 5 minutes.
          </p>
        </>
      ) : null}

      {(phase.k === "quoted" || phase.k === "expired" || phase.k === "wallet") && (
        <QuoteBox
          inv={inv}
          quote={phase.quote}
          expired={phase.k === "expired"}
          onExpire={() => setPhase((p) => (p.k === "quoted" ? { k: "expired", quote: p.quote } : p))}
        >
          {phase.k === "expired" ? (
            <Button block onClick={() => getQuote(phase.quote.asset)}>
              Price lock expired — refresh price
            </Button>
          ) : external ? (
            <ExternalWallet quote={phase.quote} onSent={() => watch(phase.quote, null)} />
          ) : (
            <>
              <PayerEmailField value={payerEmail} onChange={setPayerEmail} invalid={emailInvalid} />
              <Button
                size="lg"
                block
                loading={phase.k === "wallet"}
                loadingText="Confirm in your wallet…"
                disabled={emailInvalid}
                onClick={() => (phase.quote.asset === "NIM" ? payNim(phase.quote) : payUsdt(phase.quote))}
              >
                Pay {formatAsset(phase.quote.amount, phase.quote.asset)}
              </Button>
            </>
          )}
          {canSwitch && phase.k !== "wallet" && (
            <TextButton className="w-full" onClick={() => switchAsset(phase.quote.asset === "NIM" ? "USDT" : "NIM")}>
              Pay with {phase.quote.asset === "NIM" ? "USDT (Polygon)" : "NIM"} instead
            </TextButton>
          )}
          {canTip && phase.k !== "wallet" && (
            <TextButton className="w-full" onClick={() => setPhase({ k: "choose" })}>
              {Number(phase.quote.tip) > 0 ? "Change tip" : "Add a tip"}
            </TextButton>
          )}
        </QuoteBox>
      )}

      {phase.k === "verifying" && (
        <div className="flex flex-col items-center gap-3 py-6 text-center">
          <Spinner size="lg" />
          <p className="font-semibold">{phase.message}</p>
          <p className="text-sm text-muted">This usually takes a few seconds. You can close this page — the invoice updates on its own.</p>
        </div>
      )}

      {error && <Alert kind={/cancelled/i.test(error) ? "info" : "error"}>{error}</Alert>}
    </Card>
  );
}

/**
 * "Use a gift card": the payer types a code from this business and it comes off what they pay. They
 * can add more cards, one after the other, until nothing is left to pay, and take any of them off
 * again. A prepaid balance is put on by NimBill itself and shows here the same way. A typed code is
 * checked first and the payer sees what it takes off and what's left before it goes on. When the
 * cards cover everything, confirming pays the invoice and there's nothing left to send.
 */
function GiftCardField({
  inv,
  canAdd,
  onChanged,
}: {
  inv: PublicInvoice;
  canAdd: boolean;
  onChanged: (inv: PublicInvoice) => void;
}) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [preview, setPreview] = useState<GiftCardPreview | null>(null);
  const [cards, setCards] = useState<InvoiceGiftCard[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const creditAmount = inv.credit?.amount ?? null;

  // The cards on the invoice, again whenever what they take off changes (here, or a prepaid
  // balance NimBill put on).
  useEffect(() => {
    if (!creditAmount) {
      setCards([]);
      return;
    }
    let live = true;
    api<{ cards: InvoiceGiftCard[] }>(`/api/invoices/${inv.id}/gift-card`)
      .then((r) => live && setCards(r.cards))
      .catch(() => live && setCards(null));
    return () => {
      live = false;
    };
  }, [inv.id, creditAmount]);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const check = () =>
    run(async () => {
      const r = await api<{ preview: GiftCardPreview }>(`/api/invoices/${inv.id}/gift-card`, {
        method: "POST",
        body: { code, preview: true },
      });
      setPreview(r.preview);
    });
  type Changed = { invoice: PublicInvoice; cards: InvoiceGiftCard[] };
  const done = (r: Changed) => {
    setCode("");
    setPreview(null);
    setOpen(false);
    setCards(r.cards);
    onChanged(r.invoice);
  };
  const use = () =>
    run(async () => done(await api<Changed>(`/api/invoices/${inv.id}/gift-card`, { method: "POST", body: { code } })));
  const remove = (cardId: string) =>
    run(async () =>
      done(await api<Changed>(`/api/invoices/${inv.id}/gift-card?card=${encodeURIComponent(cardId)}`, { method: "DELETE" })),
    );
  const close = () => {
    setOpen(false);
    setPreview(null);
    setCode("");
    setError(null);
  };

  const hasCards = !!inv.credit;
  const more = canAdd && Number(inv.amountDue) > 0;

  return (
    <div className="space-y-2">
      {hasCards && (
        <div className="space-y-2 rounded-[14px] border border-ink p-3">
          {cards && cards.length > 0 ? (
            <ul className="space-y-2">
              {cards.map((c) => {
                const prepaid = c.kind === "prepaid";
                return (
                  <li key={c.id} className="flex items-center gap-3">
                    <GiftTile design={prepaid ? "midnight" : c.design} className="w-10" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold">
                        {prepaid ? "Your prepaid balance" : `Gift card ending ${c.last4}`}
                      </p>
                      <p className="text-xs text-muted tabular-nums">−{formatFiat(c.amount, inv.currency)}</p>
                    </div>
                    <TextButton onClick={() => remove(c.id)} disabled={busy}>
                      Remove
                    </TextButton>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="flex items-center gap-3">
              <GiftTile design={inv.credit!.kind === "prepaid" ? "midnight" : undefined} className="w-10" />
              <p className="min-w-0 flex-1 text-sm font-semibold">
                {inv.credit!.kind === "prepaid" ? "Paid from your prepaid balance" : "Gift card used"}
              </p>
            </div>
          )}
          <div className="space-y-1 border-t border-line pt-2 text-sm">
            <p className="flex items-baseline justify-between text-muted">
              <span>Total</span>
              <span className="tabular-nums">{formatFiat(inv.total, inv.currency)}</span>
            </p>
            {cards && cards.length > 1 && (
              <p className="flex items-baseline justify-between text-muted">
                <span>From your cards</span>
                <span className="tabular-nums">−{formatFiat(inv.credit!.amount, inv.currency)}</span>
              </p>
            )}
            <p className="flex items-baseline justify-between">
              <span className="text-muted">Left to pay</span>
              <span className="text-lg font-bold tabular-nums">{formatFiat(inv.amountDue, inv.currency)}</span>
            </p>
          </div>
          {!open && error && <p className="text-sm font-medium">{error}</p>}
        </div>
      )}

      {more && !open && (
        <button
          type="button"
          onClick={() => {
            setError(null);
            setOpen(true);
          }}
          className="flex w-full items-center gap-3 rounded-[14px] border border-dashed border-ink/40 p-3 text-left transition-colors hover:border-ink"
        >
          <GiftTile className="w-10" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">{hasCards ? "Add another gift card" : "Have a gift card?"}</span>
            <span className="block text-xs text-muted">
              {hasCards
                ? `Use another ${inv.merchantName} gift card for the ${formatFiat(inv.amountDue, inv.currency)} left.`
                : `Use one or more ${inv.merchantName} gift cards to pay all or part of this.`}
            </span>
          </span>
          <span aria-hidden className="text-lg">
            +
          </span>
        </button>
      )}

      {more && open && preview && (
        <PreviewBox
          inv={inv}
          preview={preview}
          busy={busy}
          error={error}
          onUse={use}
          onOtherCode={() => {
            setPreview(null);
            setError(null);
          }}
          onCancel={close}
        />
      )}

      {more && open && !preview && (
        <form
          className="space-y-2 rounded-[14px] border border-ink p-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (code.trim()) void check();
          }}
        >
          <Field
            label={hasCards ? "Another gift card code" : "Gift card code"}
            htmlFor="gift-card-code"
            size="sm"
            hint="It starts with GIFT-. Spaces and dashes don't matter."
          >
            <div className="flex gap-2">
              <Input
                id="gift-card-code"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="GIFT-XXXX-XXXX-XXXX-XXXX"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                autoFocus
                mono
              />
              <Button type="submit" size="sm" loading={busy} disabled={!code.trim()}>
                Check
              </Button>
            </div>
          </Field>
          {error && <p className="text-sm font-medium">{error}</p>}
          <TextButton onClick={close}>Cancel</TextButton>
        </form>
      )}
    </div>
  );
}

/** What a checked code would take off, before it goes on. */
function PreviewBox({
  inv,
  preview,
  busy,
  error,
  onUse,
  onOtherCode,
  onCancel,
}: {
  inv: PublicInvoice;
  preview: GiftCardPreview;
  busy: boolean;
  error: string | null;
  onUse: () => void;
  onOtherCode: () => void;
  onCancel: () => void;
}) {
  const name = preview.kind === "prepaid" ? "Prepaid balance" : "Gift card";
  const already = !!inv.credit;
  return (
    <div className="space-y-3 rounded-[14px] border border-ink p-3">
      <div className="flex items-center gap-3">
        <GiftTile design={preview.kind === "prepaid" ? "midnight" : preview.design} className="w-10" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">
            {name} ending {preview.last4}
          </p>
          <p className="text-xs text-muted">{formatFiat(preview.balance, preview.currency)} on the card</p>
        </div>
      </div>
      <dl className="space-y-1.5 border-t border-line pt-3 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-muted">{already ? "Left to pay now" : "Invoice total"}</dt>
          <dd className="tabular-nums">{formatFiat(already ? preview.due : inv.total, inv.currency)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-muted">From the {preview.kind === "prepaid" ? "balance" : "card"}</dt>
          <dd className="tabular-nums">−{formatFiat(preview.amount, preview.currency)}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 border-t border-line pt-1.5">
          <dt className="font-semibold">Left to pay</dt>
          <dd className="text-lg font-bold tabular-nums">{formatFiat(preview.leftToPay, preview.currency)}</dd>
        </div>
      </dl>
      <p className="text-xs text-muted">
        {preview.coversAll
          ? already
            ? "With this card, your cards cover all of it, so the invoice will be paid. No crypto payment needed."
            : "The card covers all of it, so the invoice will be paid. No crypto payment needed."
          : `You can add another card, or pay the other ${formatFiat(preview.leftToPay, preview.currency)} in the next step.`}{" "}
        {Number(preview.balanceAfter) > 0
          ? `${formatFiat(preview.balanceAfter, preview.currency)} stays on the card for next time.`
          : "This uses up the card."}
      </p>
      {error && <p className="text-sm font-medium">{error}</p>}
      <Button className="w-full" loading={busy} onClick={onUse}>
        {preview.coversAll
          ? `Pay ${formatFiat(preview.amount, preview.currency)} with the card`
          : `Use ${formatFiat(preview.amount, preview.currency)} from the card`}
      </Button>
      <div className="flex justify-between">
        <TextButton onClick={onOtherCode} disabled={busy}>
          Use a different code
        </TextButton>
        <TextButton onClick={onCancel} disabled={busy}>
          Cancel
        </TextButton>
      </div>
    </div>
  );
}

/** Optional email input so the payer receives the paid invoice details and a downloadable PDF receipt. */
function PayerEmailField({ value, onChange, invalid }: { value: string; onChange: (v: string) => void; invalid: boolean }) {
  return (
    <div className="border-t border-line pt-4">
      <Field
        label="Email for your receipt"
        optional
        htmlFor="payer-email"
        hint={
          invalid ? (
            <span className="font-medium text-ink">Enter a valid email address, or leave this blank.</span>
          ) : (
            "We'll email you the paid invoice and a receipt you can download as PDF."
          )
        }
        size="sm"
      >
        <Input
          id="payer-email"
          type="email"
          inputMode="email"
          autoComplete="email"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="you@example.com"
        />
      </Field>
    </div>
  );
}

/** Lets the client add something on top of the invoice: a share of the total, or their own amount. */
function TipPicker({
  inv,
  choice,
  onChoice,
  custom,
  onCustom,
  tip,
  tooLarge,
}: {
  inv: PublicInvoice;
  choice: TipChoice;
  onChoice: (c: TipChoice) => void;
  custom: string;
  onCustom: (v: string) => void;
  tip: number;
  tooLarge: boolean;
}) {
  const total = Number(inv.total);
  const options: { value: TipChoice; label: string }[] = [
    { value: "0", label: "None" },
    // On very small invoices a percentage rounds to nothing, so it isn't offered.
    ...TIP_PERCENTS.filter((p) => cents((total * p) / 100) > 0).map((p) => ({ value: `${p}` as TipChoice, label: `${p}%` })),
    { value: "custom", label: "Other" },
  ];
  return (
    <div className="space-y-2 border-t border-line pt-4">
      <div>
        <p className="font-semibold">
          Add a tip <span className="font-normal text-muted">(optional)</span>
        </p>
        <p className="text-sm text-muted">All of it goes to {inv.merchantName}, in the same payment.</p>
      </div>
      <SegmentedControl kind="radio" label="Tip" block options={options} value={choice} onChange={onChoice} />
      {choice === "custom" && (
        <Field
          label={
            <>
              Tip amount (<CurrencyLabel code={inv.currency} className="gap-1" />)
            </>
          }
          htmlFor="tip"
          size="sm"
        >
          <Input
            id="tip"
            inputMode="decimal"
            value={custom}
            onChange={(e) => onCustom(e.target.value.replace(/[^0-9.]/g, ""))}
            placeholder="0.00"
            autoFocus
          />
        </Field>
      )}
      {tooLarge ? (
        <p className="text-sm font-medium">That tip is too large.</p>
      ) : (
        tip > 0 && (
          <p className="flex items-baseline justify-between gap-3 text-sm">
            <span className="text-muted">
              {formatFiat(inv.amountDue, inv.currency)} + {formatFiat(tip, inv.currency)} tip
            </span>
            <span className="font-bold tabular-nums">{formatFiat(cents(Number(inv.amountDue) + tip), inv.currency)}</span>
          </p>
        )
      )}
    </div>
  );
}

function QuoteBox({
  inv,
  quote,
  expired,
  onExpire,
  children,
}: {
  inv: PublicInvoice;
  quote: Quote;
  expired: boolean;
  onExpire: () => void;
  children: React.ReactNode;
}) {
  const rate = Number(quote.rate);
  const tip = Number(quote.tip);
  return (
    <div className="space-y-3">
      <Card as="div" tone="inverse" padding="sm">
        <p className="font-mono text-[11px] tracking-wider text-paper/70 uppercase">You pay</p>
        <p className="mt-1 text-3xl font-bold tabular-nums">
          <CoinAmount units={quote.amount} asset={quote.asset} />
        </p>
        <p className="mt-1 text-sm text-paper/70">
          <CoinText>
            for {formatFiat(inv.amountDue, inv.currency)}
            {inv.credit && " left to pay"}
            {tip > 0 && ` + ${formatFiat(tip, inv.currency)} tip`} · 1 {quote.asset} ={" "}
            {rate < 0.01 ? rate.toPrecision(3) : rate.toLocaleString(undefined, { maximumFractionDigits: 4 })} {inv.currency}
          </CoinText>
        </p>
        <p className="mt-3 border-t border-paper/20 pt-3 text-sm">
          {expired ? (
            <span className="font-semibold underline underline-offset-4">Price lock expired</span>
          ) : (
            <>
              Price locked for <Countdown until={quote.expiresAt} onExpire={onExpire} />
            </>
          )}
        </p>
      </Card>
      {children}
    </div>
  );
}

/** Pay from any other Nimiq wallet with a payment link / QR that includes the invoice reference. */
function ExternalWallet({ quote, onSent }: { quote: Quote; onSent: () => void }) {
  const uri = nimiqPaymentUri(quote.recipient, quote.amount, quote.memo);
  return (
    <div className="space-y-3">
      <div className="flex justify-center border border-line bg-paper p-4">
        <QRCodeSVG value={uri} size={200} level="M" />
      </div>
      <AnchorButton href={uri} variant="secondary" block>
        Open in my Nimiq wallet
      </AnchorButton>
      <Card as="div" tone="subtle" padding="sm" className="space-y-3 text-sm">
        <p className="text-muted">Or send manually — the message is required so we can match your payment:</p>
        {/* Only the amount row gets a coin logo: the value itself stays plain so it copies exactly. */}
        <CopyRow label="To" value={quote.recipient} />
        <CopyRow label="Amount" value={(Number(quote.amount) / 100_000).toString()} suffix="NIM" />
        <CopyRow label="Message" value={quote.memo} />
      </Card>
      <Button block onClick={onSent}>
        I&apos;ve sent the payment
      </Button>
    </div>
  );
}

function CopyRow({ label, value, suffix }: { label: string; value: string; suffix?: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="min-w-0">
        <Eyebrow>{label}</Eyebrow>
        <p className="font-mono text-xs break-all">{suffix ? <CoinText>{`${value} ${suffix}`}</CoinText> : value}</p>
      </div>
      <CopyButton text={value} size="sm" />
    </div>
  );
}
