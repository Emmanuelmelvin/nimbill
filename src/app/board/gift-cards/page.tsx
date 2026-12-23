"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BoardPage } from "@/components/BoardPage";
import { CurrencySelect } from "@/components/CurrencySelect";
import { DesignPicker, GiftCardArt, GiftCardStack, GiftTag } from "@/components/GiftCardArt";
import { GiftCardShare } from "@/components/GiftCardShare";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Eyebrow,
  Field,
  Input,
  LinkButton,
  Loader,
  SegmentedControl,
  Textarea,
} from "@/components/ui";
import { api, type GiftCardView, type MerchantGiftCard, type PublicInvoice } from "@/lib/client/api";
import { useSession } from "@/lib/client/session";
import { toast } from "@/lib/client/toast";
import { formatFiat } from "@/lib/currencies";
import { DEFAULT_GIFT_CARD_DESIGN, type GiftCardDesignId } from "@/lib/gift-card-designs";

type Prepaid = { clientName: string | null; currency: string; balance: string };
type Listing = { cards: MerchantGiftCard[]; prepaid: Prepaid[] };

const VIEWS = [
  { value: "gift_card", label: "Gift cards" },
  { value: "prepaid", label: "Prepaid balances" },
] as const;

export default function GiftCards() {
  return (
    <BoardPage back="/board" title="Gift cards" description="Cards people spend with you, and money clients paid in advance.">
      <GiftCardScreen />
    </BoardPage>
  );
}

function GiftCardScreen() {
  const [data, setData] = useState<Listing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<"gift_card" | "prepaid">("gift_card");
  const [making, setMaking] = useState(false);
  useEffect(() => {
    api<Listing>("/api/gift-cards")
      .then(setData)
      .catch((e) => setError((e as Error).message));
  }, []);

  if (error) return <Alert kind="error">{error}</Alert>;
  if (!data) return <Loader compact />;

  const cards = data.cards.filter((c) => c.kind === view);
  const added = (card: GiftCardView) => {
    setData((d) => d && { ...d, cards: [{ ...card, fundingInvoiceId: null, uses: [] }, ...d.cards] });
    setMaking(false);
  };

  return (
    <div className="space-y-5">
      <SegmentedControl
        label="Show"
        options={VIEWS}
        value={view}
        onChange={(v) => {
          setView(v);
          setMaking(false);
        }}
        block
        size="md"
      />

      {view === "gift_card" ? (
        <>
          {making ? (
            <IssueGiftCard onIssued={added} onCancel={() => setMaking(false)} />
          ) : (
            <Button size="lg" block onClick={() => setMaking(true)}>
              + Make a gift card
            </Button>
          )}
          {cards.length === 0 && !making && (
            <EmptyState
              title="No gift cards yet"
              description="Make one to give away, or add a gift card product so visitors to your page can buy one."
              action={
                <LinkButton href="/board/products/new" variant="secondary" size="sm">
                  Sell gift cards
                </LinkButton>
              }
            />
          )}
        </>
      ) : (
        <>
          {data.prepaid.length > 0 && <PrepaidSummary prepaid={data.prepaid} />}
          {making ? (
            <NewPrepaid onCancel={() => setMaking(false)} />
          ) : (
            <Button size="lg" block onClick={() => setMaking(true)}>
              + New prepaid balance
            </Button>
          )}
          {cards.length === 0 && !making && (
            <EmptyState
              title="No prepaid balances yet"
              description="A client pays you in advance. Your next invoices to them are paid from it, and you both see what's left."
            />
          )}
        </>
      )}

      {cards.length > 0 && (
        <div className="space-y-2">
          <Eyebrow>
            {cards.length} {view === "prepaid" ? (cards.length === 1 ? "balance" : "balances") : cards.length === 1 ? "card" : "cards"}
            {cards.length > 1 && " · tap one to see it"}
          </Eyebrow>
          <GiftCardStack
            // A fresh stack when a card is added, so the new one opens.
            key={cards[0].id}
            label={view === "prepaid" ? "Prepaid balances" : "Gift cards"}
            items={cards}
            card={(c) => ({
              kind: c.kind,
              merchantName: c.merchantName,
              currency: c.currency,
              amount: c.amount,
              balance: c.balance,
              code: c.code,
              last4: c.last4,
              status: c.status,
              onHold: c.uses.some((u) => u.status === "held"),
              holder: c.kind === "prepaid" ? c.clientName : c.recipientName,
              design: c.design,
            })}
            renderDetails={(c) => <CardDetails card={c} />}
          />
        </div>
      )}
    </div>
  );
}

/** What's under the open card: where it came from, what it paid for, and its code to pass on. */
function CardDetails({ card }: { card: MerchantGiftCard }) {
  const spent = Math.round((Number(card.amount) - Number(card.balance)) * 100) / 100;
  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {card.status === "pending" ? (
          <Badge variant="muted">Waiting for payment</Badge>
        ) : Number(card.balance) <= 0 ? (
          <Badge variant="muted">Used up</Badge>
        ) : (
          <Badge variant="solid">Active</Badge>
        )}
        <Badge variant="outline">
          {card.kind === "prepaid" ? "Paid in advance" : card.source === "sold" ? "Bought on your page" : "Made by you"}
        </Badge>
        <span className="ml-auto text-xs text-muted">{new Date(card.createdAt).toLocaleDateString()}</span>
      </div>

      {card.status === "active" && (
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-muted">Left</dt>
            <dd className="text-title tabular-nums">{formatFiat(card.balance, card.currency)}</dd>
          </div>
          <div>
            <dt className="text-muted">Spent</dt>
            <dd className="text-title tabular-nums">{formatFiat(spent, card.currency)}</dd>
          </div>
        </dl>
      )}

      {card.kind === "gift_card" && <GiftTag to={card.recipientName} message={card.message} />}

      {card.uses.length > 0 && (
        <div>
          <Eyebrow>Spent on</Eyebrow>
          <ul className="mt-2 divide-y divide-line border-y border-line text-sm">
            {card.uses.map((u, i) => (
              <li key={i} className="flex items-baseline justify-between gap-3 py-2">
                <span className="min-w-0 truncate">
                  {u.invoiceNumber ? `Invoice ${u.invoiceNumber}` : "An invoice"}
                  {u.status === "held" && <span className="text-muted"> · not paid yet</span>}
                </span>
                <span className="shrink-0 tabular-nums">−{formatFiat(u.amount, card.currency)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {card.fundingInvoiceId && (
        <LinkButton href={`/i/${card.fundingInvoiceId}`} variant="secondary" size="sm" block className="min-h-11">
          {card.status === "pending" ? "See the invoice to pay it in" : "See the invoice that paid for it"}
        </LinkButton>
      )}

      {card.code && card.path && card.status === "active" && (
        <div className="border-t border-line pt-4">
          <GiftCardShare
            code={card.code}
            path={card.path}
            kind={card.kind}
            merchantName={card.merchantName}
            balance={card.balance}
            currency={card.currency}
          />
        </div>
      )}
    </Card>
  );
}

/** A gift card the merchant makes themselves, to give away or sell in person. It works straight away. */
function IssueGiftCard({ onIssued, onCancel }: { onIssued: (card: GiftCardView) => void; onCancel: () => void }) {
  const { merchant } = useSession();
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(merchant?.displayCurrency ?? "USD");
  const [recipientName, setRecipientName] = useState("");
  const [message, setMessage] = useState("");
  const [design, setDesign] = useState<string>(DEFAULT_GIFT_CARD_DESIGN);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const value = Number(amount);
  const valid = value > 0;

  return (
    <Card className="space-y-4">
      <CardHeader title="Make a gift card" description="It works as soon as it's made. Hand out the code, or send the link." />
      <GiftCardArt
        kind="gift_card"
        merchantName={merchant?.name || "Your business"}
        currency={currency}
        amount={valid ? value : 0}
        balance={valid ? value : 0}
        last4="••••"
        holder={recipientName.trim() || null}
        design={design}
      />
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!valid) return;
          setBusy(true);
          setError(null);
          try {
            const r = await api<{ card: GiftCardView }>("/api/gift-cards", {
              body: {
                kind: "gift_card",
                amount: value,
                currency,
                design: design as GiftCardDesignId,
                ...(recipientName.trim() ? { recipientName: recipientName.trim() } : {}),
                ...(message.trim() ? { message: message.trim() } : {}),
              },
            });
            toast.success("Gift card made", { description: `Worth ${formatFiat(r.card.amount, r.card.currency)}. Share the code below.` });
            onIssued(r.card);
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="grid grid-cols-[1fr_auto] items-end gap-2">
          <Field label="Worth" htmlFor="gift-amount">
            <Input
              id="gift-amount"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
              placeholder="0.00"
              className="font-semibold tabular-nums"
              required
            />
          </Field>
          <div className="w-36">
            <CurrencySelect value={currency} onChange={setCurrency} />
          </div>
        </div>
        <DesignPicker value={design} onChange={setDesign} />
        <Field label="Who it's for" optional htmlFor="gift-recipient">
          <Input
            id="gift-recipient"
            value={recipientName}
            onChange={(e) => setRecipientName(e.target.value)}
            placeholder="Amaka"
            maxLength={80}
          />
        </Field>
        <Field label="Message" optional htmlFor="gift-message">
          <Textarea
            id="gift-message"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Thanks for being a great customer!"
            maxLength={200}
          />
        </Field>
        {error && <Alert kind="error">{error}</Alert>}
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" loading={busy} disabled={!valid}>
            Make gift card
          </Button>
        </div>
      </form>
    </Card>
  );
}

/** A client pays in advance: an invoice for the amount now, and a balance their next invoices come out of. */
function NewPrepaid({ onCancel }: { onCancel: () => void }) {
  const router = useRouter();
  const { merchant } = useSession();
  const [clientName, setClientName] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(merchant?.displayCurrency ?? "USD");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const value = Number(amount);
  const valid = value > 0 && clientName.trim().length > 0;

  return (
    <Card className="space-y-4">
      <CardHeader
        title="New prepaid balance"
        description="We make an invoice for the amount. Once your client pays it, your next invoices to them (same name and currency) are paid from the balance first."
      />
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!valid) return;
          setBusy(true);
          setError(null);
          try {
            const r = await api<{ invoice: PublicInvoice }>("/api/gift-cards", {
              body: {
                kind: "prepaid",
                clientName: clientName.trim(),
                clientEmail: clientEmail.trim(),
                amount: value,
                currency,
                ...(note.trim() ? { note: note.trim() } : {}),
              },
            });
            router.push(`/i/${r.invoice.id}?created=1`);
          } catch (err) {
            setError((err as Error).message);
            setBusy(false);
          }
        }}
      >
        <Field label="Client" htmlFor="prepaid-client" hint="Use the same name you put on their invoices.">
          <Input
            id="prepaid-client"
            value={clientName}
            onChange={(e) => setClientName(e.target.value)}
            placeholder="Acme Ltd"
            maxLength={80}
          />
        </Field>
        <Field label="Client email" optional htmlFor="prepaid-email">
          <Input
            id="prepaid-email"
            type="email"
            inputMode="email"
            value={clientEmail}
            onChange={(e) => setClientEmail(e.target.value)}
            placeholder="billing@acme.com"
          />
        </Field>
        <div className="grid grid-cols-[1fr_auto] items-end gap-2">
          <Field label="Amount paid in advance" htmlFor="prepaid-amount">
            <Input
              id="prepaid-amount"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
              placeholder="0.00"
              className="font-semibold tabular-nums"
              required
            />
          </Field>
          <div className="w-36">
            <CurrencySelect value={currency} onChange={setCurrency} />
          </div>
        </div>
        <Field label="Note on the invoice" optional htmlFor="prepaid-note">
          <Textarea
            id="prepaid-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Retainer for March"
            maxLength={500}
          />
        </Field>
        {error && <Alert kind="error">{error}</Alert>}
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" loading={busy} disabled={!valid}>
            Make the invoice
          </Button>
        </div>
      </form>
    </Card>
  );
}

/** What each client still has in advance. */
function PrepaidSummary({ prepaid }: { prepaid: Prepaid[] }) {
  return (
    <Card as="div" padding="none">
      <ul className="divide-y divide-line">
        {prepaid.map((p) => (
          <li key={`${p.clientName}-${p.currency}`} className="flex items-baseline justify-between gap-3 p-3">
            <span className="min-w-0 truncate font-semibold">{p.clientName}</span>
            <span className="shrink-0 text-sm text-muted">
              <span className="font-semibold text-ink tabular-nums">{formatFiat(p.balance, p.currency)}</span> left
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
