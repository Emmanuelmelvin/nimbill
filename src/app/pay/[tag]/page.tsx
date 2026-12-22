"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { CurrencySelect } from "@/components/CurrencySelect";
import { GiftTile } from "@/components/GiftCardArt";
import { ProductImage } from "@/components/ProductImage";
import { ProductPreview } from "@/components/ProductPreview";
import {
  Alert,
  Badge,
  Button,
  CoinText,
  CopyButton,
  Field,
  Input,
  Loader,
  LogoMark,
  SegmentedControl,
  TextLink,
  Textarea,
  cx,
  useHref,
} from "@/components/ui";
import { api, type PublicInvoice } from "@/lib/client/api";
import { useSession } from "@/lib/client/session";
import { formatFiat } from "@/lib/currencies";
import { AppError } from "@/lib/errors";
import { PayerEmail } from "@/lib/schemas";
import type { PublicBoard } from "@/lib/board-server";

type Tab = "pay" | "products";

/** A merchant's public pay page: pay any amount, or buy one of their products. No account needed. */
export default function PayBoard() {
  const { tag } = useParams<{ tag: string }>();
  const [board, setBoard] = useState<PublicBoard | null>(null);
  const [error, setError] = useState<{ notFound: boolean; message: string } | null>(null);
  useEffect(() => {
    api<PublicBoard>(`/api/pay/${encodeURIComponent(decodeURIComponent(tag))}`)
      .then(setBoard)
      .catch((e) => setError({ notFound: AppError.is(e) && e.code === "NOT_FOUND", message: (e as Error).message }));
  }, [tag]);

  return (
    <div className="pt-6">
      <Link href="/" className="mx-auto flex w-max items-center gap-2 text-ink" aria-label="NimBill home">
        <LogoMark size={24} />
        <span className="font-semibold tracking-tighter">NimBill</span>
      </Link>
      <div className="mt-6">
        {error ? (
          <div className="rounded-2xl border border-line p-6 text-center">
            <p className="text-title">{error.notFound ? "No board here" : "Couldn't load this board"}</p>
            <p className="mt-1 text-sm text-muted">
              {error.notFound ? "No one has that tag. Check the link you were sent." : error.message}
            </p>
          </div>
        ) : board ? (
          <Board board={board} />
        ) : (
          <Loader />
        )}
      </div>
    </div>
  );
}

function Board({ board }: { board: PublicBoard }) {
  const { merchant, products } = board;
  const { merchant: me } = useSession();
  const href = useHref();
  const own = me?.address === merchant.address;
  const tabs = [
    ...(merchant.openAmounts ? [{ value: "pay" as Tab, label: `Pay ${merchant.name.split(" ")[0]}` }] : []),
    ...(products.length ? [{ value: "products" as Tab, label: `Products · ${products.length}` }] : []),
  ];
  const [tab, setTab] = useState<Tab>(tabs[0]?.value ?? "pay");

  return (
    <div className="space-y-4">
      {own && <Alert kind="info">This is how visitors see your board. You can&apos;t pay yourself here.</Alert>}

      <section className="overflow-hidden rounded-2xl border border-line bg-paper">
        <div className="p-5">
          <div className="flex items-center justify-between gap-3">
            <span className="font-mono text-eyebrow text-muted uppercase">Pay link</span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-ink px-2.5 py-0.5 font-mono text-eyebrow font-semibold">
              <span aria-hidden className="h-1.5 w-1.5 bg-ink" />
              <CoinText>{merchant.acceptsUsdt ? "NIM · USDT" : "NIM"}</CoinText>
            </span>
          </div>
          <div className="mt-5 flex items-center gap-4">
            <Avatar src={merchant.avatarUrl} name={merchant.name} className="w-16 text-4xl" />
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted">To</p>
              <h1 className="text-title-lg break-words">{merchant.handle}</h1>
              <p className="mt-0.5 text-sm text-muted">
                {merchant.name}
                {merchant.bio && ` · ${merchant.bio}`}
              </p>
            </div>
          </div>
          {tabs.length > 1 && (
            <div className="mt-5">
              <SegmentedControl label="What to pay" options={tabs} value={tab} onChange={setTab} block />
            </div>
          )}
        </div>

        {tabs.length === 0 ? (
          <p className="border-t border-dashed border-edge bg-subtle p-5 text-sm text-muted">
            {merchant.name} isn&apos;t taking payments here right now.
          </p>
        ) : tab === "pay" ? (
          <OpenAmount board={board} own={own} />
        ) : (
          <ProductPicker board={board} own={own} />
        )}
      </section>

      <div className="flex justify-center">
        <CopyButton text={href} label="Copy link" size="sm" />
      </div>
      <p className="text-center text-xs text-muted">Paid wallet to wallet and checked on the blockchain. NimBill never holds the money.</p>
      <p className="text-center text-xs text-muted">
        New to NimBill?{" "}
        <TextLink href="/" muted>
          See how it works
        </TextLink>
      </p>
      <p className="text-center text-xs text-muted">
        Paying from a program or AI agent?{" "}
        <TextLink href="/docs" muted>
          Use the API
        </TextLink>
      </p>
    </div>
  );
}

/** Starts the invoice on the server, then opens it to pay like any other invoice. */
function useStartPayment(tag: string) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function start(body: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      const { invoice } = await api<{ invoice: PublicInvoice }>(`/api/pay/${tag}/invoices`, { body });
      router.push(`/i/${invoice.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return { start, busy, error };
}

/** How many to buy: − and + buttons around the number (1 to 100, the most one invoice allows). */
function QuantityStepper({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const step =
    "flex h-11 w-11 items-center justify-center font-mono text-lg transition-colors hover:bg-subtle disabled:opacity-30 disabled:hover:bg-transparent";
  return (
    <div className="flex items-center justify-between gap-3">
      <span id="qty-label" className="text-sm font-medium">
        Quantity
      </span>
      <div role="group" aria-labelledby="qty-label" className="flex items-center overflow-hidden rounded-full border border-edge">
        <button type="button" className={step} aria-label="One fewer" disabled={value <= 1} onClick={() => onChange(value - 1)}>
          −
        </button>
        <output aria-live="polite" className="w-10 border-x border-line text-center font-mono leading-[2.75rem] font-semibold tabular-nums">
          {value}
        </output>
        <button type="button" className={step} aria-label="One more" disabled={value >= 100} onClick={() => onChange(value + 1)}>
          +
        </button>
      </div>
    </div>
  );
}

/** The part of the card under the tear line: the total and the button. */
function Stub({ children }: { children: React.ReactNode }) {
  return <div className="space-y-3 border-t border-dashed border-edge bg-subtle p-5">{children}</div>;
}

function OpenAmount({ board, own }: { board: PublicBoard; own: boolean }) {
  const { start, busy, error } = useStartPayment(board.merchant.tag);
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(board.products[0]?.currency ?? "USD");
  const [description, setDescription] = useState("");
  const [payerName, setPayerName] = useState("");
  const [payerEmail, setPayerEmail] = useState("");
  const cleanEmail = payerEmail.trim();
  const emailInvalid = cleanEmail.length > 0 && !PayerEmail.safeParse(cleanEmail).success;
  const value = Number(amount);
  const ready = value > 0 && description.trim() !== "" && payerName.trim() !== "" && !emailInvalid;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (ready && !own)
          void start({
            amount: value,
            currency,
            description: description.trim(),
            payerName: payerName.trim(),
            ...(cleanEmail ? { payerEmail: cleanEmail } : {}),
          });
      }}
    >
      <div className="space-y-4 px-5 pb-5">
        <div className="grid grid-cols-[1fr_auto] items-end gap-2">
          <Field label="Amount" htmlFor="pay-amount">
            <Input
              id="pay-amount"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
              placeholder="0.00"
              className="text-title tabular-nums"
            />
          </Field>
          <div className="w-36">
            <CurrencySelect value={currency} onChange={setCurrency} />
          </div>
        </div>
        <Field label="What's it for?" htmlFor="pay-for">
          <Input
            id="pay-for"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Logo design deposit"
            maxLength={120}
          />
        </Field>
        <Field label="Your name" htmlFor="pay-name" hint="So they know who paid.">
          <Input
            id="pay-name"
            value={payerName}
            onChange={(e) => setPayerName(e.target.value)}
            placeholder="Tunde Bello"
            maxLength={80}
            autoComplete="name"
          />
        </Field>
        <Field
          label="Your email"
          optional
          htmlFor="pay-email"
          hint={
            emailInvalid ? (
              <span className="font-medium text-ink">Enter a valid email address, or leave this blank.</span>
            ) : (
              "Receive the paid invoice and a receipt you can download as PDF."
            )
          }
        >
          <Input
            id="pay-email"
            type="email"
            inputMode="email"
            value={payerEmail}
            onChange={(e) => setPayerEmail(e.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
          />
        </Field>
      </div>
      <Stub>
        {value > 0 && (
          <div className="flex items-baseline justify-between">
            <span className="font-mono text-eyebrow text-muted uppercase">You pay</span>
            <span className="text-title tabular-nums">{formatFiat(value, currency)}</span>
          </div>
        )}
        {error && <Alert kind="error">{error}</Alert>}
        <Button type="submit" size="lg" block loading={busy} disabled={!ready || own}>
          Continue to pay →
        </Button>
        <p className="text-center text-xs text-muted">
          <CoinText>{`Next you pick ${board.merchant.acceptsUsdt ? "NIM or USDT" : "NIM"}. The price is locked for 5 minutes.`}</CoinText>
        </p>
      </Stub>
    </form>
  );
}

function ProductPicker({ board, own }: { board: PublicBoard; own: boolean }) {
  const { start, busy, error } = useStartPayment(board.merchant.tag);
  const [picked, setPicked] = useState<string | null>(board.products.length === 1 ? board.products[0].id : null);
  const [quantity, setQuantity] = useState(1);
  const [payerName, setPayerName] = useState("");
  const [payerEmail, setPayerEmail] = useState("");
  const [giftTo, setGiftTo] = useState("");
  const [giftMessage, setGiftMessage] = useState("");
  const cleanEmail = payerEmail.trim();
  const emailInvalid = cleanEmail.length > 0 && !PayerEmail.safeParse(cleanEmail).success;
  // The product being looked at up close, if any.
  const [previewId, setPreviewId] = useState<string | null>(null);
  const product = board.products.find((p) => p.id === picked) ?? null;
  const preview = board.products.find((p) => p.id === previewId) ?? null;
  const total = product ? Math.round(Number(product.price) * quantity * 100) / 100 : 0;
  // A gift card is bought one at a time, and can carry a name and a note for the person it's for.
  const gift = product?.kind === "gift_card";

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (product && payerName.trim() && !emailInvalid && !own)
          void start({
            productId: product.id,
            quantity: gift ? 1 : quantity,
            payerName: payerName.trim(),
            ...(cleanEmail ? { payerEmail: cleanEmail } : {}),
            ...(gift && giftTo.trim() ? { giftTo: giftTo.trim() } : {}),
            ...(gift && giftMessage.trim() ? { giftMessage: giftMessage.trim() } : {}),
          });
      }}
    >
      <ul className="divide-y divide-line border-t border-line">
        {board.products.map((p) => {
          const on = p.id === picked;
          return (
            <li key={p.id} className={cx("flex items-start gap-3 p-4 transition-colors", on ? "bg-subtle" : "hover:bg-subtle")}>
              {/* The picture opens the preview; the rest of the row picks the product. */}
              <button
                type="button"
                onClick={() => setPreviewId(p.id)}
                aria-label={`See ${p.name} up close`}
                className="group relative shrink-0 cursor-zoom-in"
              >
                {p.kind === "gift_card" && !p.imageUrl ? (
                  <GiftTile design={p.design} className="w-20" />
                ) : (
                  <ProductImage src={p.imageUrl} alt="" className="w-20 transition-colors group-hover:border-ink" />
                )}
                <span
                  aria-hidden
                  className="absolute right-0 bottom-0 flex h-6 w-6 items-center justify-center border-t border-l border-ink bg-paper"
                >
                  <svg
                    width="12"
                    height="12"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="square"
                  >
                    <path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" />
                  </svg>
                </span>
              </button>
              <div className="min-w-0 flex-1">
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="radio"
                    name="product"
                    className="sr-only"
                    checked={on}
                    onChange={() => {
                      setPicked(p.id);
                      setQuantity(1);
                    }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2 font-semibold">
                      {p.name}
                      {p.kind === "gift_card" && <Badge variant="outline">Gift card</Badge>}
                    </span>
                    {p.description && <span className="mt-0.5 line-clamp-2 text-sm text-muted">{p.description}</span>}
                    <span className="mt-1 block font-mono text-sm font-semibold tabular-nums">{formatFiat(p.price, p.currency)}</span>
                  </span>
                  <span
                    aria-hidden
                    className={cx(
                      "mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-ink",
                      on && "bg-ink text-paper",
                    )}
                  >
                    {on && "✓"}
                  </span>
                </label>
                <button
                  type="button"
                  onClick={() => setPreviewId(p.id)}
                  className="mt-1 text-xs font-medium underline decoration-1 underline-offset-4 hover:decoration-2"
                >
                  Details
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <ProductPreview
        // A fresh preview for each product, so its quantity and zoom start over.
        key={previewId ?? "none"}
        product={preview}
        merchantName={board.merchant.name}
        initialQuantity={preview && preview.id === picked ? quantity : 1}
        chosen={!!preview && preview.id === picked}
        onChoose={(n) => {
          setPicked(previewId);
          setQuantity(n);
          setPreviewId(null);
          // Next step: their name, unless it's already filled in.
          if (!payerName.trim()) setTimeout(() => document.getElementById("buy-name")?.focus(), 50);
        }}
        onClose={() => setPreviewId(null)}
        quantityControl={(value, onChange) =>
          preview?.kind === "gift_card" ? null : <QuantityStepper value={value} onChange={onChange} />
        }
      />
      <div className="space-y-4 border-t border-line p-5">
        {product && !gift && <QuantityStepper value={quantity} onChange={setQuantity} />}
        {gift && (
          <div className="space-y-4 rounded-[14px] border border-dashed border-ink/40 p-4">
            <div>
              <p className="font-semibold">Is it a present?</p>
              <p className="text-sm text-muted">Add their name and a note. Both go on the card. Leave them blank if it&apos;s for you.</p>
            </div>
            <Field label="Who it's for" optional htmlFor="gift-to" size="sm">
              <Input id="gift-to" value={giftTo} onChange={(e) => setGiftTo(e.target.value)} placeholder="Amaka" maxLength={60} />
            </Field>
            <Field label="Your message" optional htmlFor="gift-message" size="sm">
              <Textarea
                id="gift-message"
                value={giftMessage}
                onChange={(e) => setGiftMessage(e.target.value)}
                placeholder="Happy birthday! Treat yourself."
                maxLength={200}
              />
            </Field>
          </div>
        )}
        <Field label="Your name" htmlFor="buy-name" hint="So they know who paid.">
          <Input
            id="buy-name"
            value={payerName}
            onChange={(e) => setPayerName(e.target.value)}
            placeholder="Tunde Bello"
            maxLength={80}
            autoComplete="name"
          />
        </Field>
        <Field
          label="Your email"
          optional
          htmlFor="buy-email"
          hint={
            emailInvalid ? (
              <span className="font-medium text-ink">Enter a valid email address, or leave this blank.</span>
            ) : (
              "Receive the paid invoice and a receipt you can download as PDF."
            )
          }
        >
          <Input
            id="buy-email"
            type="email"
            inputMode="email"
            value={payerEmail}
            onChange={(e) => setPayerEmail(e.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
          />
        </Field>
      </div>
      <Stub>
        {product && (
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate font-mono text-eyebrow text-muted uppercase">
              {quantity > 1 ? `${quantity} × ${product.name}` : product.name}
            </span>
            <span className="shrink-0 text-title tabular-nums">{formatFiat(total, product.currency)}</span>
          </div>
        )}
        {error && <Alert kind="error">{error}</Alert>}
        <Button type="submit" size="lg" block loading={busy} disabled={!product || !payerName.trim() || emailInvalid || own}>
          {gift ? "Buy gift card →" : product ? "Buy and pay →" : "Pick a product"}
        </Button>
      </Stub>
    </form>
  );
}
