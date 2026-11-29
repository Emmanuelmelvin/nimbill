"use client";
import { getHostFiat } from "@nimiq/mini-app-sdk";
import { useRouter } from "next/navigation";
import { posthog } from "posthog-js";
import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Checkbox,
  CoinText,
  Dropdown,
  Field,
  Header,
  Input,
  Label,
  OpenInNimiqPay,
  PageTitle,
  Textarea,
} from "@/components/ui";
import { CurrencyLabel } from "@/components/CurrencyIcon";
import { CurrencySelect } from "@/components/CurrencySelect";
import { api, type BookClient, type PublicInvoice, type PublicRecurringInvoice } from "@/lib/client/api";
import { useSession } from "@/lib/client/session";
import { CURRENCIES, formatFiat } from "@/lib/currencies";
import { latestSendOn, utcToday, type RecurringIntervalInput } from "@/lib/schemas";

type Row = { description: string; quantity: string; unitPrice: string };
const emptyRow = (): Row => ({ description: "", quantity: "1", unitPrice: "" });
const LAST_CURRENCY = "nimbill:currency";
const showDate = (d: string) =>
  new Date(d + "T00:00:00").toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

const INTERVAL_OPTIONS: { value: RecurringIntervalInput; label: string; short: string }[] = [
  { value: "weekly", label: "Weekly", short: "wk" },
  { value: "biweekly", label: "Every 2 weeks", short: "2 wk" },
  { value: "monthly", label: "Monthly", short: "mo" },
  { value: "quarterly", label: "Every 3 months", short: "qtr" },
  { value: "yearly", label: "Yearly", short: "yr" },
];

const DUE_DAYS_OPTIONS = [
  { value: "0", label: "Due on issue date" },
  { value: "7", label: "Within 7 days" },
  { value: "14", label: "Within 14 days" },
  { value: "30", label: "Within 30 days" },
] as const;

export default function NewInvoice() {
  const router = useRouter();
  const { merchant, loading } = useSession();
  const [clientName, setClientName] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  // Clients to pick from: the ones saved for later, then anyone billed before.
  const [book, setBook] = useState<BookClient[]>([]);
  const [saveIt, setSaveIt] = useState(true);
  const [currency, setCurrency] = useState("USD");
  const [rows, setRows] = useState<Row[]>([emptyRow()]);
  const [note, setNote] = useState("");
  const [dueDate, setDueDate] = useState("");
  // Scheduled invoices go out on UTC days, so "today" here is the UTC date too.
  const [today] = useState(() => utcToday());
  const [lastSendOn] = useState(() => latestSendOn());
  // The day the invoice goes out (the first one, when repeating). Today = now.
  const [sendOn, setSendOn] = useState(today);
  const [isRepeat, setIsRepeat] = useState(false);
  const [interval, setInterval] = useState<RecurringIntervalInput>("monthly");
  const [dueDays, setDueDays] = useState<(typeof DUE_DAYS_OPTIONS)[number]["value"]>("7");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rateFor, setRateFor] = useState<{ currency: string; NIM: number; USDT: number } | null>(null);
  const rates = rateFor?.currency === currency ? rateFor : null;

  // Default currency: last one used, else the fiat the user picked in Nimiq Pay.
  // Read after mount (localStorage / host context don't exist during server render).
  // Drop-off analytics: how many who open the form go on to send an invoice (invoice_created, server).
  useEffect(() => {
    posthog.capture("new_invoice_started");
  }, []);

  useEffect(() => {
    const pick = localStorage.getItem(LAST_CURRENCY) || getHostFiat?.();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time sync from browser-only storage
    if (pick && CURRENCIES.some((c) => c.code === pick)) setCurrency(pick);
  }, []);

  useEffect(() => {
    api<{ clients: BookClient[] }>("/api/clients")
      .then((r) => setBook(r.clients))
      .catch(() => {}); // the picker is a shortcut; typing the name still works
  }, []);

  // "Duplicate": /new?from=<invoice id> starts from that invoice's client, currency, items and note.
  // (Read from the URL after mount; the page itself is prerendered without it.)
  const [copied, setCopied] = useState<string | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time sync from browser URL query
    if (params.get("recurring") === "1") setIsRepeat(true);
    const from = params.get("from");
    if (!from || !/^[a-z0-9]{6,20}$/.test(from)) return;
    api<{ invoice: PublicInvoice; isOwner: boolean; clientEmail: string | null }>(`/api/invoices/${from}`)
      .then(({ invoice, isOwner, clientEmail: fromEmail }) => {
        if (!isOwner) return;
        setClientName(invoice.clientName);
        if (fromEmail) setClientEmail(fromEmail);
        setCurrency(invoice.currency);
        setRows(invoice.items.map((i) => ({ description: i.description, quantity: String(i.quantity), unitPrice: String(i.unitPrice) })));
        setNote(invoice.note ?? "");
        setCopied(invoice.number);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let alive = true;
    api<{ rates: { NIM: number; USDT: number } }>(`/api/rates?currency=${currency}`)
      .then((r) => alive && setRateFor({ currency, ...r.rates }))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [currency]);

  const total = useMemo(
    () => Math.round(rows.reduce((s, r) => s + (Number(r.quantity) || 0) * (Number(r.unitPrice) || 0), 0) * 100) / 100,
    [rows],
  );

  if (loading) return <Header back="/invoices" />;
  if (!merchant) {
    return (
      <>
        <Header back="/invoices" />
        <OpenInNimiqPay text="Sign in with Nimiq Pay to create invoices." />
      </>
    );
  }

  const nameKey = clientName.trim().toLowerCase();
  const picked = book.find((c) => c.name.toLowerCase() === nameKey);
  const clientOptions = book.map((c) => ({
    value: c.name.toLowerCase(),
    label: c.name,
    detail: c.email ?? (c.saved ? undefined : "billed before"),
  }));

  const update = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const intervalMeta = INTERVAL_OPTIONS.find((o) => o.value === interval) ?? INTERVAL_OPTIONS[2];
  const later = sendOn > today;
  // NimBill emails the invoice itself when it repeats or goes out later, so it needs an address.
  const emailRequired = isRepeat || later;

  return (
    <>
      <Header back="/invoices" />
      <PageTitle title={isRepeat ? "New recurring invoice" : "New invoice"} />
      {copied && <Alert className="mb-5">Copied from {copied}. Change anything you like before creating it.</Alert>}
      <form
        className="space-y-5"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            localStorage.setItem(LAST_CURRENCY, currency);
            const { invoice, recurring, scheduled } = await api<{
              invoice: PublicInvoice | null;
              recurring: PublicRecurringInvoice | null;
              scheduled: PublicRecurringInvoice | null;
            }>("/api/invoices", {
              body: {
                clientName,
                clientEmail,
                currency,
                items: rows
                  .filter((r) => r.description || r.unitPrice)
                  .map((r) => ({ ...r, quantity: Number(r.quantity), unitPrice: Number(r.unitPrice) })),
                note,
                dueDate: isRepeat ? "" : dueDate,
                sendOn: later ? sendOn : "",
                recurring: isRepeat ? { interval, dueDays: Number(dueDays) } : undefined,
                // Saved clients are kept up to date (e.g. a new email); new ones only if asked.
                saveClient: picked?.saved ? true : saveIt,
              },
            });
            const itemCount = rows.filter((r) => r.description || r.unitPrice).length;
            if (recurring) posthog.capture("recurring_form_submitted", { currency, interval, item_count: itemCount });
            else if (scheduled) posthog.capture("invoice_schedule_submitted", { currency, item_count: itemCount });
            else posthog.capture("invoice_form_submitted", { currency, item_count: itemCount });
            if (invoice) router.replace(`/i/${invoice.id}?created=1`);
            else router.replace(recurring ? "/invoices?view=recurring" : "/invoices?view=scheduled");
          } catch (err) {
            setError((err as Error).message);
            setBusy(false);
          }
        }}
      >
        <Card className="space-y-4">
          {book.length > 0 && (
            <Field label="Saved clients" htmlFor="saved-client">
              <Dropdown
                id="saved-client"
                labels="name"
                options={clientOptions}
                value={picked ? picked.name.toLowerCase() : ""}
                placeholder="Choose a client…"
                onChange={(key) => {
                  const c = book.find((x) => x.name.toLowerCase() === key);
                  if (!c) return;
                  setClientName(c.name);
                  setClientEmail(c.email ?? "");
                }}
              />
            </Field>
          )}
          <Field label="Bill to" htmlFor="client">
            <Input
              id="client"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="Client or company name"
              required
              maxLength={80}
            />
          </Field>
          <Field
            label="Client email"
            htmlFor="email"
            optional={!emailRequired}
            hint={
              isRepeat
                ? "Required for recurring invoices: NimBill emails each new invoice here automatically, and your client can unsubscribe anytime."
                : later
                  ? "Required for scheduled invoices: NimBill emails the invoice here on the day you picked."
                  : "For your records only. Your client never sees it."
            }
          >
            <Input
              id="email"
              type="email"
              value={clientEmail}
              onChange={(e) => setClientEmail(e.target.value)}
              placeholder="client@example.com"
              required={emailRequired}
            />
          </Field>
          {nameKey && !picked?.saved && (
            <Checkbox
              label="Save this client"
              description="Pick them from the list next time."
              checked={saveIt}
              onChange={(e) => setSaveIt(e.target.checked)}
            />
          )}
          {isRepeat ? (
            // Each repeated invoice gets its own due date from the payment terms below.
            <Field label="Currency" htmlFor="currency">
              <CurrencySelect id="currency" value={currency} onChange={setCurrency} />
            </Field>
          ) : (
            <div className="grid gap-4 min-[420px]:grid-cols-2 min-[420px]:gap-3">
              <Field label="Currency" htmlFor="currency">
                <CurrencySelect id="currency" value={currency} onChange={setCurrency} />
              </Field>
              <Field label="Due date" htmlFor="due" optional>
                <Input id="due" type="date" value={dueDate} min={later ? sendOn : today} onChange={(e) => setDueDate(e.target.value)} />
              </Field>
            </div>
          )}
        </Card>

        <Card className="space-y-3">
          <h2 className="font-bold">Items</h2>
          {rows.map((r, i) => (
            <div key={i} className="space-y-2 border border-line bg-subtle p-3">
              <div className="flex gap-2">
                <Input
                  value={r.description}
                  onChange={(e) => update(i, { description: e.target.value })}
                  placeholder="e.g. Website design"
                  aria-label={`Item ${i + 1} description`}
                  required
                  maxLength={120}
                />
                {rows.length > 1 && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-12 w-12"
                    onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}
                    aria-label={`Remove item ${i + 1}`}
                  >
                    ✕
                  </Button>
                )}
              </div>
              <div className="grid grid-cols-[5rem_1fr] gap-2">
                <div>
                  <Label size="sm" htmlFor={`qty-${i}`}>
                    Qty
                  </Label>
                  <Input
                    id={`qty-${i}`}
                    inputMode="decimal"
                    value={r.quantity}
                    onChange={(e) => update(i, { quantity: e.target.value.replace(/[^0-9.]/g, "") })}
                    required
                  />
                </div>
                <div>
                  <Label size="sm" htmlFor={`price-${i}`}>
                    Price (<CurrencyLabel code={currency} className="gap-1" />)
                  </Label>
                  <Input
                    id={`price-${i}`}
                    inputMode="decimal"
                    value={r.unitPrice}
                    onChange={(e) => update(i, { unitPrice: e.target.value.replace(/[^0-9.]/g, "") })}
                    placeholder="0.00"
                    required
                  />
                </div>
              </div>
            </div>
          ))}
          <Button variant="secondary" block onClick={() => setRows((rs) => [...rs, emptyRow()])} disabled={rows.length >= 30}>
            + Add item
          </Button>
          <div className="flex items-end justify-between border-t border-ink pt-3">
            <span className="font-medium">Total</span>
            <span className="text-right">
              <span className="block text-2xl font-bold tabular-nums">{formatFiat(total, currency)}</span>
              {rates && total > 0 && (
                <span className="block font-mono text-xs text-muted">
                  <CoinText>
                    ≈ {Math.ceil(total / rates.NIM).toLocaleString()} NIM today
                    {merchant.evmAddress ? ` · ${(total / rates.USDT).toFixed(2)} USDT` : ""}
                  </CoinText>
                </span>
              )}
            </span>
          </div>
        </Card>

        <Card>
          <Field label="Note to client" htmlFor="note" optional>
            <Textarea
              id="note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              placeholder="Thanks for your business!"
            />
          </Field>
        </Card>

        {/* When it goes out, and whether it repeats: options on the same form that show only the fields they need. */}
        <Card className="space-y-4">
          <Field
            label={isRepeat ? "First invoice on" : "Send on"}
            htmlFor="send-on"
            hint={
              later
                ? `Nothing is sent before then. On ${showDate(sendOn)} NimBill creates the invoice and emails it to your client.`
                : "Today sends it now. Pick a later day to schedule it."
            }
          >
            <Input
              id="send-on"
              type="date"
              value={sendOn}
              min={today}
              max={lastSendOn}
              required
              onChange={(e) => setSendOn(e.target.value || today)}
            />
          </Field>
          <Checkbox
            label="Repeat this invoice"
            description="NimBill sends your client a new copy automatically, on a schedule you choose."
            checked={isRepeat}
            onChange={(e) => setIsRepeat(e.target.checked)}
          />
          {isRepeat && (
            <>
              <div className="grid gap-4 min-[420px]:grid-cols-2 min-[420px]:gap-3">
                <Field label="Repeat every" htmlFor="interval">
                  <Dropdown id="interval" labels="name" options={INTERVAL_OPTIONS} value={interval} onChange={setInterval} />
                </Field>
                <Field label="Payment terms" htmlFor="due-days">
                  <Dropdown id="due-days" labels="name" options={DUE_DAYS_OPTIONS} value={dueDays} onChange={setDueDays} />
                </Field>
              </div>
              {!clientEmail.trim() && (
                <p className="text-xs text-muted">Add your client&apos;s email above: each new invoice is emailed there.</p>
              )}
            </>
          )}
        </Card>

        <Alert>
          {isRepeat ? (
            <>
              Creates the first invoice {later ? `on ${showDate(sendOn)}` : "today"} and repeats {intervalMeta.label.toLowerCase()}. Each
              cycle locks the live NIM
              {merchant.evmAddress ? " or USDT" : ""} rate when your client pays.
            </>
          ) : later ? (
            <>
              You can send it early, change the day or cancel it under Invoices → Scheduled. Your client pays the exact amount in NIM
              {merchant.evmAddress ? " or USDT" : ""} at the live rate when they pay.
            </>
          ) : (
            <>
              Your client pays the exact amount in NIM{merchant.evmAddress ? " or USDT" : ""} at the live rate when they pay. Money goes
              straight to your wallet.
            </>
          )}
        </Alert>
        {error && <Alert kind="error">{error}</Alert>}
        <Button type="submit" size="lg" block loading={busy} disabled={total <= 0}>
          {isRepeat
            ? `Start recurring · ${formatFiat(total, currency)} / ${intervalMeta.short}`
            : later
              ? `Schedule for ${showDate(sendOn)} · ${formatFiat(total, currency)}`
              : `Create invoice · ${formatFiat(total, currency)}`}
        </Button>
      </form>
    </>
  );
}
