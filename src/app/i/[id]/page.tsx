"use client";
import { QRCodeSVG } from "qrcode.react";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { GiftCardArt, GiftTag } from "@/components/GiftCardArt";
import { GiftCardShare } from "@/components/GiftCardShare";
import { InvoiceDoc } from "@/components/InvoiceDoc";
import { RemindActions, RemindMenu, ViewedStatus, daysOverdue } from "@/components/InvoiceReminder";
import { PayPanel } from "@/components/PayPanel";
import { StakeCard } from "@/components/StakeCard";
import {
  Alert,
  AnchorButton,
  Button,
  Card,
  CardHeader,
  CodeBlock,
  CoinAmount,
  CopyButton,
  Disclosure,
  Field,
  Header,
  Input,
  LinkButton,
  Loader,
  TextButton,
  TextLink,
  cx,
  useCanShare,
  useOrigin,
} from "@/components/ui";
import { api, type GiftCardView, type InvoiceRecurringSummary, type PublicInvoice } from "@/lib/client/api";
import { nimExplorerTx, openInNimiqPayLink, polygonExplorerTx } from "@/lib/client/nimiq";
import { useSession } from "@/lib/client/session";
import { toast } from "@/lib/client/toast";
import { formatFiat } from "@/lib/currencies";
import { creditName } from "@/lib/gift-card-names";

/** This invoice buys a gift card or prepaid balance; `card` (with its code) once it's paid. */
type FundedCard = { kind: "gift_card" | "prepaid"; card: GiftCardView | null };

const INTERVAL_ADJECTIVE: Record<InvoiceRecurringSummary["interval"], string> = {
  weekly: "weekly",
  biweekly: "bi-weekly",
  monthly: "monthly",
  quarterly: "quarterly",
  yearly: "yearly",
};

export default function InvoicePage() {
  return (
    <Suspense fallback={<Header />}>
      <InvoiceScreen />
    </Suspense>
  );
}

function InvoiceScreen() {
  const { id } = useParams<{ id: string }>();
  const created = useSearchParams().get("created") === "1";
  const { merchant } = useSession();
  const [inv, setInv] = useState<PublicInvoice | null>(null);
  const [isOwner, setIsOwner] = useState(false);
  const [recurring, setRecurring] = useState<InvoiceRecurringSummary | null>(null);
  const [viewedAt, setViewedAt] = useState<string | null>(null);
  const [clientEmail, setClientEmail] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [justPaid, setJustPaid] = useState(false);
  const [paidPayerEmail, setPaidPayerEmail] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [giftCard, setGiftCard] = useState<FundedCard | null>(null);

  const load = useCallback(() => {
    // view=1: this is the invoice page, so a visit by anyone but the owner marks it "Viewed".
    api<{
      invoice: PublicInvoice;
      isOwner: boolean;
      recurring: InvoiceRecurringSummary | null;
      viewedAt: string | null;
      clientEmail: string | null;
      giftCard: FundedCard | null;
    }>(`/api/invoices/${id}?view=1`)
      .then((r) => {
        setError(null);
        setInv(r.invoice);
        setIsOwner(r.isOwner);
        setRecurring(r.recurring);
        setViewedAt(r.viewedAt);
        setClientEmail(r.clientEmail);
        setGiftCard(r.giftCard);
      })
      .catch((e) => setError(e.message));
  }, [id]);
  useEffect(load, [load, merchant?.address]);

  // Owners watching an unpaid invoice see it flip to paid without refreshing.
  useEffect(() => {
    if (!inv || inv.status !== "unpaid" || !isOwner) return;
    const t = setInterval(load, 15_000);
    return () => clearInterval(t);
  }, [inv, isOwner, load]);

  const onPaid = useCallback(
    (p: PublicInvoice, payerEmail?: string) => {
      setInv(p);
      setJustPaid(true);
      if (payerEmail) setPaidPayerEmail(payerEmail);
      // A bought gift card comes with the invoice once it's paid: fetch it, code and all.
      if (giftCard) load();
    },
    [giftCard, load],
  );

  if (error) {
    return (
      <>
        <Header back="/" />
        <Alert kind="error">{error}</Alert>
        <Button variant="secondary" block className="mt-4" onClick={load}>
          Try again
        </Button>
      </>
    );
  }
  if (!inv) {
    return (
      <>
        <Header back="/" />
        <Loader />
      </>
    );
  }

  const ownerView = isOwner && !preview;

  return (
    <>
      <Header back={isOwner ? "/invoices" : undefined} />
      <div className="space-y-4">
        {inv.isDemo && (
          <Alert kind="warn" title="Sample invoice">
            Pay it to see the whole flow: rate lock → wallet → on-chain verification → receipt. It costs about $0.05 in NIM.
          </Alert>
        )}
        {created && ownerView && inv.status === "unpaid" && (
          <Alert kind="success">Invoice created. Send the link or the Nimbill number to your client.</Alert>
        )}

        {inv.status === "paid" && giftCard?.card && <BoughtCard card={giftCard.card} fresh={justPaid} isOwner={isOwner} />}

        {inv.status === "paid" && <PaidBanner inv={inv} fresh={justPaid} isOwner={isOwner} initialPayerEmail={paidPayerEmail} />}

        <InvoiceDoc inv={inv} />

        {inv.status === "unpaid" && ownerView && (
          <SharePanel inv={inv} viewedAt={viewedAt} clientEmail={clientEmail} onCancelled={setInv} />
        )}
        {inv.status === "unpaid" && ownerView && inv.credit?.kind === "prepaid" && <PrepaidNote inv={inv} onChanged={setInv} />}
        {inv.status === "unpaid" && !ownerView && giftCard && (
          <Card tone="subtle" className="text-sm">
            {giftCard.kind === "prepaid"
              ? `Once this is paid, ${inv.merchantName} takes your next invoices from this balance, and you can see what's left.`
              : "Once you've paid, your gift card and its code show up right here, ready to keep or send to someone."}
          </Card>
        )}
        {inv.status === "unpaid" && !ownerView && (
          <PayPanel inv={inv} onPaid={onPaid} onChanged={setInv} giftCards={!giftCard} selfPreview={isOwner} />
        )}
        {recurring && !ownerView && (
          <Card tone="subtle" className="text-sm text-muted">
            {recurring.status === "cancelled" ? (
              <p>
                This was a {INTERVAL_ADJECTIVE[recurring.interval]} recurring invoice from{" "}
                <span className="font-semibold text-ink">{inv.merchantName}</span>. Future recurring invoices for this schedule have been
                stopped.
              </p>
            ) : (
              <p>
                This is a {INTERVAL_ADJECTIVE[recurring.interval]} recurring invoice from{" "}
                <span className="font-semibold text-ink">{inv.merchantName}</span>. Don&apos;t want to receive future invoices?{" "}
                <TextLink href={recurring.unsubscribePath}>Unsubscribe from this schedule</TextLink>.
              </p>
            )}
          </Card>
        )}
        {isOwner && inv.status === "unpaid" && (
          <TextButton className="w-full" onClick={() => setPreview((p) => !p)}>
            {preview ? "Back to my view" : "Preview as client"}
          </TextButton>
        )}
        {isOwner && !inv.isDemo && !preview && (
          <div className="grid gap-2 min-[420px]:grid-cols-2">
            <LinkButton href={`/new?from=${inv.id}`} variant="secondary" block>
              Duplicate this invoice
            </LinkButton>
            {/* `recurring` is null for an invoice that was only scheduled once. */}
            {recurring ? (
              <LinkButton href="/invoices?view=recurring" variant="secondary" block>
                Manage recurring schedule
              </LinkButton>
            ) : (
              <LinkButton href={`/new?from=${inv.id}&recurring=1`} variant="secondary" block>
                Make recurring
              </LinkButton>
            )}
          </div>
        )}
        {inv.status === "cancelled" && <Alert>This invoice was cancelled by {inv.merchantName}. No payment is due.</Alert>}
        {inv.status === "expired" && (
          <>
            <Alert>This invoice expired before it was paid, so it can&apos;t be paid now. No payment is due.</Alert>
            {/* "Pay with NimBill": the store can start a new order (its address is checked server-side). */}
            {inv.returnUrl && !isOwner && (
              <AnchorButton href={inv.returnUrl} size="md" block className="min-h-11">
                Back to {new URL(inv.returnUrl).host} →
              </AnchorButton>
            )}
          </>
        )}

        {isOwner && inv.status === "paid" && inv.payment?.asset === "NIM" && (
          <StakeCard suggestedLuna={Number(inv.payment.amount)} title="Stake what you just earned" />
        )}

        {!merchant && !inv.isDemo && (
          <p className="pt-2 text-center text-sm text-muted">
            Freelancer? <TextLink href="/">Send your own invoices with NimBill</TextLink>
          </p>
        )}
      </div>
    </>
  );
}

function PaidBanner({
  inv,
  fresh,
  isOwner,
  initialPayerEmail,
}: {
  inv: PublicInvoice;
  fresh: boolean;
  isOwner: boolean;
  initialPayerEmail?: string | null;
}) {
  const p = inv.payment;
  const explorer = !p ? null : p.asset === "NIM" ? nimExplorerTx(p.txHash) : polygonExplorerTx(p.txHash);
  const paidAt = p?.paidAt ?? inv.paidAt;
  const credit = Number(inv.credit?.amount ?? 0);
  const names = inv.credit ? creditName(inv.credit.kind, inv.credit.count) : creditName("gift_card");
  const pdfHref = `/api/invoices/${inv.id}/receipt`;
  const [email, setEmail] = useState(initialPayerEmail ?? "");
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(initialPayerEmail ?? null);

  return (
    <Card tone="strong" className={cx("text-center", fresh && "animate-[pop_.4s_ease-out]")}>
      <div aria-hidden className="mx-auto flex h-14 w-14 items-center justify-center bg-ink text-3xl text-paper">
        ✓
      </div>
      <h2 className="mt-3 text-xl font-bold">{fresh ? "Payment confirmed!" : isOwner ? "You've been paid" : "Paid"}</h2>
      {p ? (
        <>
          <p className="mt-1 text-muted">
            <CoinAmount units={p.amount} asset={p.asset as "NIM" | "USDT"} /> for{" "}
            {formatFiat(Math.round((Number(inv.total) - credit) * 100) / 100, inv.currency)}
            {credit > 0 && ` (after the ${names.name})`}
            {Number(p.tip) > 0 && ` + ${formatFiat(p.tip!, inv.currency)} tip`} · {new Date(p.paidAt).toLocaleString()}
          </p>
          <p className="mt-1 font-mono text-[11px] tracking-wider text-muted uppercase">
            Verified on the {p.asset === "NIM" ? "Nimiq" : "Polygon"} blockchain
          </p>
        </>
      ) : (
        <p className="mt-1 text-muted">
          {formatFiat(inv.total, inv.currency)} paid with {names.a}
          {paidAt && ` · ${new Date(paidAt).toLocaleString()}`}
        </p>
      )}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <LinkButton href={`/i/${inv.id}/receipt`} size="sm" className="min-h-11">
          View receipt
        </LinkButton>
        <AnchorButton href={pdfHref} download={`NimBill-Receipt-${inv.number}.pdf`} variant="secondary" size="sm" className="min-h-11">
          Download PDF
        </AnchorButton>
        {explorer && (
          <AnchorButton href={explorer} target="_blank" rel="noreferrer" variant="secondary" size="sm" className="col-span-2 min-h-11">
            On-chain proof ↗
          </AnchorButton>
        )}
        {/* "Pay with NimBill": back to the store that sent the payer here (its address is checked server-side). */}
        {inv.returnUrl && !isOwner && (
          <AnchorButton href={inv.returnUrl} size="md" className="col-span-2 min-h-11">
            Back to {new URL(inv.returnUrl).host} →
          </AnchorButton>
        )}
      </div>
      {!isOwner && !inv.isDemo && (
        <div className="mt-4 border-t border-line pt-4 text-left">
          {sentTo ? (
            <p className="text-center text-xs text-muted">
              Receipt and PDF emailed to <span className="font-semibold text-ink">{sentTo}</span>.
            </p>
          ) : (
            <form
              className="space-y-2"
              onSubmit={async (e) => {
                e.preventDefault();
                const target = email.trim();
                if (!target) return;
                setSending(true);
                try {
                  const res = await api<{ sent: boolean }>(`/api/invoices/${inv.id}/receipt`, { body: { email: target } });
                  if (!res.sent) {
                    toast.error("Couldn't send receipt", { description: "Email isn't available right now. Download the PDF instead." });
                    return;
                  }
                  setSentTo(target);
                  toast.success("Receipt sent", { description: `Emailed to ${target} with a PDF receipt.` });
                } catch (err) {
                  toast.error("Couldn't send receipt", { description: (err as Error).message });
                } finally {
                  setSending(false);
                }
              }}
            >
              <Field
                label={
                  <>
                    Email me this receipt &amp; PDF <span className="font-normal text-muted">(optional)</span>
                  </>
                }
                htmlFor="paid-receipt-email"
                size="sm"
              >
                <div className="flex gap-2">
                  <Input
                    id="paid-receipt-email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                  />
                  <Button type="submit" size="sm" variant="secondary" loading={sending} disabled={!email.trim()}>
                    Send
                  </Button>
                </div>
              </Field>
            </form>
          )}
        </div>
      )}
    </Card>
  );
}

/** The gift card or prepaid balance this invoice bought, with its code to keep or pass on. */
function BoughtCard({ card, fresh, isOwner }: { card: GiftCardView; fresh: boolean; isOwner: boolean }) {
  const gift = card.kind === "gift_card";
  return (
    <Card className={cx("space-y-4", fresh && "animate-[pop_.4s_ease-out]")}>
      <CardHeader
        title={
          gift ? (isOwner ? "The gift card they bought" : "Your gift card") : isOwner ? "Their prepaid balance" : "Your prepaid balance"
        }
        description={
          gift
            ? isOwner
              ? "It's active now. Whoever has the code can spend it on your page."
              : `Spend it with ${card.merchantName}, all at once or bit by bit. Keep the code, or send it to someone as a gift.`
            : `New invoices from ${card.merchantName} are paid from this balance first. Keep the code to check what's left.`
        }
      />
      <GiftCardArt
        kind={card.kind}
        merchantName={card.merchantName}
        currency={card.currency}
        amount={card.amount}
        balance={card.balance}
        code={card.code}
        last4={card.last4}
        status={card.status}
        holder={gift ? card.recipientName : card.clientName}
        design={card.design}
      />
      {gift && <GiftTag to={card.recipientName} message={card.message} />}
      {card.code && card.path && (
        <GiftCardShare
          code={card.code}
          path={card.path}
          kind={card.kind}
          merchantName={card.merchantName}
          balance={card.balance}
          currency={card.currency}
        />
      )}
    </Card>
  );
}

/** The merchant's view of an invoice their client's prepaid balance is paying. */
function PrepaidNote({ inv, onChanged }: { inv: PublicInvoice; onChanged: (i: PublicInvoice) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Card tone="subtle" className="space-y-2 text-sm">
      <p>
        <span className="font-semibold">{formatFiat(inv.credit!.amount, inv.currency)}</span> of this comes from {inv.clientName}&apos;s{" "}
        {creditName("prepaid", inv.credit!.count).name}.{" "}
        {Number(inv.amountDue) > 0
          ? `They pay the other ${formatFiat(inv.amountDue, inv.currency)}.`
          : "There's nothing left for them to pay."}
      </p>
      <TextButton
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const r = await api<{ invoice: PublicInvoice }>(`/api/invoices/${inv.id}/gift-card`, { method: "DELETE" });
            onChanged(r.invoice);
            toast.success("Prepaid balance taken off", { description: "The money is back on their balance." });
          } catch (e) {
            toast.error("Couldn't take it off", { description: (e as Error).message });
          } finally {
            setBusy(false);
          }
        }}
      >
        Don&apos;t use the balance for this invoice
      </TextButton>
    </Card>
  );
}

function SharePanel({
  inv,
  viewedAt,
  clientEmail,
  onCancelled,
}: {
  inv: PublicInvoice;
  viewedAt: string | null;
  clientEmail: string | null;
  onCancelled: (i: PublicInvoice) => void;
}) {
  const late = daysOverdue(inv);
  const origin = useOrigin();
  const canShare = useCanShare();
  const url = origin ? `${origin}/i/${inv.id}` : "";
  const [showQr, setShowQr] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  // The plain NimBill link: it opens in any browser, where the client can pay with Nimiq Pay or
  // (payFromOtherChains) from another chain. Inside Nimiq Pay it goes straight to paying.
  const nimiqPayUrl = url ? openInNimiqPayLink(url) : "";
  const shareText = `Invoice ${inv.number} from ${inv.merchantName}: ${formatFiat(inv.total, inv.currency)}. Pay with NIM${inv.acceptsUsdt ? " or USDT" : ""}:`;

  return (
    <Card className="space-y-3">
      <CardHeader
        title="Get paid"
        description={
          inv.payFromOtherChains
            ? `Send this link to ${inv.clientName}. It opens in any browser: they can pay with Nimiq Pay, or with crypto from another chain or exchange.`
            : `Send this link to ${inv.clientName}. It opens the invoice, and they pay in a few taps with Nimiq Pay.`
        }
      />
      <ViewedStatus viewedAt={viewedAt} />
      {/* Overdue: the reminder comes first, it's the one thing to do now. */}
      {late > 0 && <RemindMenu inv={inv} clientEmail={clientEmail} />}
      <CodeBlock>{url || "…"}</CodeBlock>
      <div className="grid grid-cols-2 gap-2">
        {canShare ? (
          <Button onClick={() => navigator.share({ title: `Invoice ${inv.number}`, text: shareText, url }).catch(() => {})}>Share</Button>
        ) : (
          <AnchorButton href={`https://wa.me/?text=${encodeURIComponent(`${shareText} ${url}`)}`} target="_blank" rel="noreferrer">
            WhatsApp
          </AnchorButton>
        )}
        <CopyButton text={url} label="Copy link" />
      </div>
      <Button variant="secondary" block onClick={() => setShowQr((s) => !s)}>
        {showQr ? "Hide QR code" : "Show QR code (in person)"}
      </Button>
      {showQr && url && (
        <div className="flex flex-col items-center gap-2 border border-line py-4">
          <QRCodeSVG value={url} size={220} level="M" />
          <p className="text-xs text-muted">Client scans with their phone camera</p>
        </div>
      )}
      <div className="space-y-2 border-t border-line pt-3">
        <div>
          <h3 className="font-bold">Or send just the Nimbill number</h3>
          <p className="mt-1 text-sm text-muted">
            No link needed. {inv.clientName} opens NimBill in Nimiq Pay, pastes this number under &ldquo;Pay an invoice&rdquo; and pays.
          </p>
        </div>
        <CodeBlock className="text-center text-lg font-bold tracking-wider break-normal">{inv.nimbillNumber}</CodeBlock>
        <CopyButton text={inv.nimbillNumber} label="Copy Nimbill number" block />
      </div>
      <Disclosure summary="More options">
        {late === 0 && (
          <div className="space-y-2 pb-1">
            <p className="text-sm font-semibold">Send a reminder</p>
            <RemindActions inv={inv} clientEmail={clientEmail} size="sm" />
          </div>
        )}
        <CopyButton text={nimiqPayUrl} label="Copy Nimiq Pay link" size="sm" block className="min-h-11" />
        <Button
          variant="danger"
          size="sm"
          block
          className="min-h-11"
          loading={cancelling}
          onClick={async () => {
            if (!confirm("Cancel this invoice? Your client will no longer be able to pay it.")) return;
            setCancelling(true);
            try {
              const r = await api<{ invoice: PublicInvoice }>(`/api/invoices/${inv.id}`, { method: "DELETE" });
              onCancelled(r.invoice);
              toast.success("Invoice cancelled", { description: `${inv.clientName} can no longer pay it.` });
            } catch (e) {
              toast.error("Couldn't cancel the invoice", { description: (e as Error).message });
            } finally {
              setCancelling(false);
            }
          }}
        >
          Cancel invoice
        </Button>
      </Disclosure>
    </Card>
  );
}
