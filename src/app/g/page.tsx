"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { GiftCardArt, GiftTag, GiftTile } from "@/components/GiftCardArt";
import { GiftCardShare } from "@/components/GiftCardShare";
import { Alert, Button, Card, CardHeader, Disclosure, Eyebrow, Field, Header, Input, LinkButton, TextButton } from "@/components/ui";
import { api, type GiftCardCheck } from "@/lib/client/api";
import { formatFiat } from "@/lib/currencies";

// The balance page. A shared link is /g#GIFT-…: the code sits in the fragment, so it never shows up in
// server logs or link previews. The page reads it, asks the server about it, and shows the card.

/** The code in the link, if it came with one. Read after hydration (the server never sees it). */
const subscribe = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};
const readHash = () => decodeURIComponent(window.location.hash.slice(1));
const noHash = () => "";

export default function GiftCardBalance() {
  const fromLink = useSyncExternalStore(subscribe, readHash, noHash);
  const [typed, setTyped] = useState<string | null>(null);
  const code = typed ?? fromLink;
  const [busy, setBusy] = useState(false);
  // The code in the link is checked straight away; until the answer comes, the button spins.
  const [linkChecked, setLinkChecked] = useState<string | null>(null);
  const checkingLink = !!fromLink && linkChecked !== fromLink;
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<GiftCardCheck | null>(null);

  async function check(raw: string) {
    if (!raw.trim()) return;
    setBusy(true);
    setError(null);
    try {
      setResult(await api<GiftCardCheck>("/api/gift-cards/check", { body: { code: raw } }));
    } catch (e) {
      setResult(null);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!fromLink) return;
    api<GiftCardCheck>("/api/gift-cards/check", { body: { code: fromLink } })
      .then((r) => {
        setResult(r);
        setError(null);
      })
      .catch((e) => setError((e as Error).message))
      .finally(() => setLinkChecked(fromLink));
  }, [fromLink]);

  const card = result?.card;
  // Money on an invoice that isn't paid yet: not spent until it is, and it comes back if it isn't.
  const held = result?.uses.filter((u) => u.status === "held").reduce((sum, u) => sum + Number(u.amount), 0) ?? 0;
  return (
    <>
      <Header back="/" />
      <div className="space-y-5">
        {!card ? (
          <Card className="space-y-4">
            <div className="flex items-center gap-3">
              <GiftTile design="sunset" className="w-12" />
              <CardHeader title="Check a gift card" description="See what's left on it and where to spend it." />
            </div>
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                void check(code);
              }}
            >
              <Field label="Gift card code" htmlFor="check-code" hint="It starts with GIFT-. Spaces and dashes don't matter.">
                <Input
                  id="check-code"
                  value={code}
                  onChange={(e) => setTyped(e.target.value.toUpperCase())}
                  placeholder="GIFT-XXXX-XXXX-XXXX-XXXX"
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  mono
                />
              </Field>
              {error && <Alert kind="error">{error}</Alert>}
              <Button type="submit" size="lg" block loading={busy || checkingLink} disabled={!code.trim()}>
                Check balance
              </Button>
            </form>
          </Card>
        ) : (
          <>
            <div className="text-center">
              <Eyebrow>{card.kind === "prepaid" ? "Prepaid balance" : "Gift card"}</Eyebrow>
              <h1 className="mt-1 text-2xl font-bold tracking-tight">
                {card.status === "pending"
                  ? "Not paid for yet"
                  : Number(card.balance) > 0
                    ? `${formatFiat(card.balance, card.currency)} to spend`
                    : held > 0
                      ? "On an invoice"
                      : "All spent"}
              </h1>
              <p className="mt-1 text-sm text-muted">With {card.merchantName}. It never expires.</p>
              {held > 0 && (
                <p className="mt-1 text-sm text-muted">
                  {formatFiat(held, card.currency)} is on an invoice that isn&apos;t paid yet. If it isn&apos;t paid, the money comes back
                  here.
                </p>
              )}
            </div>

            <GiftCardArt
              kind={card.kind}
              merchantName={card.merchantName}
              currency={card.currency}
              amount={card.amount}
              balance={card.balance}
              code={card.code}
              last4={card.last4}
              status={card.status}
              onHold={held > 0}
              holder={card.kind === "prepaid" ? card.clientName : card.recipientName}
              design={card.design}
            />
            {card.kind === "gift_card" && <GiftTag to={card.recipientName} message={card.message} />}

            {card.status === "active" && Number(card.balance) > 0 && (
              <Card className="space-y-3">
                <CardHeader
                  title="How to spend it"
                  description={
                    card.kind === "prepaid"
                      ? `There's nothing to do: ${card.merchantName} takes your next invoices from this balance first.`
                      : `Pay any ${card.merchantName} invoice, or buy from their page, and tap "Have a gift card?" when you pay. Use it all at once or bit by bit.`
                  }
                />
                {result.payPath && card.kind === "gift_card" && (
                  <LinkButton href={result.payPath} size="lg" block>
                    Shop with {card.merchantName} →
                  </LinkButton>
                )}
              </Card>
            )}

            {result.uses.length > 0 && (
              <Card className="space-y-2">
                <Eyebrow>Spent so far</Eyebrow>
                <ul className="divide-y divide-line text-sm">
                  {result.uses.map((u, i) => (
                    <li key={i} className="flex items-baseline justify-between gap-3 py-2">
                      <span className="min-w-0 truncate">
                        {new Date(u.at).toLocaleDateString()}
                        {u.invoiceNumber && <span className="text-muted"> · invoice {u.invoiceNumber}</span>}
                        {u.status === "held" && <span className="text-muted"> · not paid yet</span>}
                      </span>
                      <span className="shrink-0 tabular-nums">−{formatFiat(u.amount, card.currency)}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            {card.code && card.path && card.status === "active" && Number(card.balance) > 0 && (
              <Disclosure summary="Pass it on">
                <GiftCardShare
                  code={card.code}
                  path={card.path}
                  kind={card.kind}
                  merchantName={card.merchantName}
                  balance={card.balance}
                  currency={card.currency}
                />
              </Disclosure>
            )}

            <TextButton
              className="w-full"
              onClick={() => {
                history.replaceState(null, "", "/g");
                setResult(null);
                setTyped("");
              }}
            >
              Check another card
            </TextButton>
          </>
        )}
      </div>
    </>
  );
}
