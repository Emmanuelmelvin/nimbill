"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import {
  Alert,
  AnchorButton,
  Badge,
  Button,
  Card,
  CoinAmount,
  Dropdown,
  EmptyState,
  Field,
  Input,
  LinkButton,
  Loader,
  SegmentedControl,
  Stat,
  StatusBadge,
  TextButton,
  TextLink,
} from "@/components/ui";
import { EarningsCard } from "@/components/EarningsCard";
import { InvoiceFilters } from "@/components/InvoiceFilters";
import { daysOverdue, RemindMenu, timeAgo } from "@/components/InvoiceReminder";
import { TabPage } from "@/components/TabPage";
import { TransferList } from "@/components/TransferList";
import { api, type BookClient, type PublicInvoice, type PublicRecurringInvoice } from "@/lib/client/api";
import { toast } from "@/lib/client/toast";
import { formatFiat } from "@/lib/currencies";
import { localDate, type EarningPoint } from "@/lib/earnings";
import { latestSendOn, utcToday } from "@/lib/schemas";
import {
  activeFilterCount,
  countByStatus,
  currenciesUsed,
  DEFAULT_QUERY,
  filterInvoices,
  isOverdue,
  type InvoiceQuery,
  type StatusFilter,
} from "@/lib/invoice-filters";
import { formatMoney, type Fx } from "@/lib/money";

/** An invoice as its owner sees it: with the private client email, when the client first opened it, and a dollar value for adding up. */
type OwnInvoice = PublicInvoice & {
  clientEmail: string | null;
  viewedAt: string | null;
  usd: number | null;
  sentBy: "recurring" | "schedule" | null;
};
type Listing = {
  invoices: OwnInvoice[];
  recurring: PublicRecurringInvoice[];
  /** One-off invoices waiting for their send date. */
  scheduled: PublicRecurringInvoice[];
  fx: Fx | null;
  currency: string;
};

const VIEWS = [
  { value: "invoices", label: "Invoices" },
  { value: "clients", label: "Clients" },
  { value: "transfers", label: "Transfers" },
] as const;
type View = (typeof VIEWS)[number]["value"];

const INTERVAL_LABELS: Record<PublicRecurringInvoice["interval"], { badge: string; per: string }> = {
  once: { badge: "Once", per: "" },
  weekly: { badge: "Weekly", per: "wk" },
  biweekly: { badge: "Every 2 weeks", per: "2 wk" },
  monthly: { badge: "Monthly", per: "mo" },
  quarterly: { badge: "Quarterly", per: "qtr" },
  yearly: { badge: "Yearly", per: "yr" },
};

// The status chips, in order. "scheduled" and "recurring" aren't invoice statuses: they show invoices
// waiting to be sent, and the schedules that repeat them, so only the full list offers them.
const STATUSES: readonly StatusFilter[] = ["all", "unpaid", "overdue", "paid", "cancelled", "expired", "scheduled", "recurring"];
const CLIENT_STATUSES = STATUSES.filter((s) => s !== "scheduled" && s !== "recurring");

const EXPORT_RANGES = [
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "1y", label: "Last 12 months" },
  { value: "all", label: "All time" },
] as const;

const showDate = (d: string) => new Date(d + "T00:00:00").toLocaleDateString();

type ScheduleAction = "pause" | "resume" | "cancel" | "issue_now";

/** PATCH /api/recurring/[id]: shared by the Scheduled and Recurring lists. */
const patchSchedule = (id: string, body: { action: ScheduleAction } | { action: "reschedule"; sendOn: string }) =>
  api<{ recurring: PublicRecurringInvoice; invoice: PublicInvoice | null }>(`/api/recurring/${id}`, { method: "PATCH", body });

export default function Invoices() {
  return (
    <TabPage
      title="Invoices"
      description="Every invoice you've sent, the clients you bill, and your tag transfers — all verified on-chain."
    >
      <Suspense fallback={<Loader compact />}>
        <InvoicesScreen />
      </Suspense>
    </TabPage>
  );
}

function InvoicesScreen() {
  const [data, setData] = useState<Listing | null>(null);
  const [error, setError] = useState<string | null>(null);
  // "/invoices?view=transfers" opens straight on transfers (linked from the send screen), and
  // "?view=recurring" / "?view=scheduled" on those filters (linked from emails and after creating one).
  const params = useSearchParams();
  const initialView = params.get("view");
  const [view, setView] = useState<View>(initialView === "transfers" ? "transfers" : "invoices");
  // "?view=overdue" is linked from the home screen's overdue tile. The filters stay as they are when
  // switching to Clients and back.
  const [query, setQuery] = useState<InvoiceQuery>(() => ({
    ...DEFAULT_QUERY,
    status: initialView === "recurring" || initialView === "scheduled" || initialView === "overdue" ? initialView : "all",
  }));

  const load = () => {
    api<Listing>("/api/invoices")
      .then(setData)
      .catch((e) => setError(e.message));
  };

  useEffect(() => {
    load();
  }, []);

  const showingRecurring = view === "invoices" && query.status === "recurring";
  const showingScheduled = view === "invoices" && query.status === "scheduled";

  // New invoices start from the + in the tab bar, so this page has no create button of its own.
  return (
    <div className="space-y-5">
      {error && <Alert kind="error">{error}</Alert>}
      {!data && !error && <Loader compact />}
      {data && (
        <>
          <SegmentedControl label="View" options={VIEWS} value={view} onChange={setView} size="md" block />
          {view === "transfers" ? (
            <TransferList />
          ) : data.invoices.length === 0 && (data.recurring ?? []).length === 0 && (data.scheduled ?? []).length === 0 ? (
            <EmptyState
              title="No invoices yet"
              description="Create your first one — it takes under a minute."
              action={
                <LinkButton href="/new" variant="secondary" size="sm">
                  Create an invoice
                </LinkButton>
              }
            />
          ) : view === "invoices" ? (
            <InvoiceList
              invoices={data.invoices}
              recurring={data.recurring ?? []}
              scheduled={data.scheduled ?? []}
              query={query}
              onQuery={setQuery}
              fx={data.fx}
              currency={data.currency}
              onChanged={load}
            />
          ) : (
            <ClientList {...data} />
          )}
          {view !== "transfers" && !showingRecurring && !showingScheduled && data.invoices.some((i) => i.status === "paid") && (
            <ExportCard />
          )}
        </>
      )}
    </div>
  );
}

/**
 * A searchable, filterable invoice list. With `recurring` and `scheduled`, the status chips also offer
 * "Scheduled" and "Recurring" and the filters are controlled by the caller; without them (one
 * client's invoices) it keeps its own.
 */
function InvoiceList({
  invoices,
  recurring,
  scheduled,
  query: controlledQuery,
  onQuery,
  fx,
  currency,
  onChanged,
}: {
  invoices: OwnInvoice[];
  recurring?: PublicRecurringInvoice[];
  scheduled?: PublicRecurringInvoice[];
  query?: InvoiceQuery;
  onQuery?: (q: InvoiceQuery) => void;
  fx: Fx | null;
  currency: string;
  onChanged?: () => void;
}) {
  const [ownQuery, setOwnQuery] = useState<InvoiceQuery>(DEFAULT_QUERY);
  const query = controlledQuery ?? ownQuery;
  const setQuery = onQuery ?? setOwnQuery;
  const today = localDate();
  const shown = useMemo(() => filterInvoices(invoices, query, today), [invoices, query, today]);
  const counts = useMemo(
    () => ({
      ...countByStatus(invoices, query, today),
      ...(recurring ? { recurring: recurring.length } : {}),
      ...(scheduled ? { scheduled: scheduled.length } : {}),
    }),
    [invoices, recurring, scheduled, query, today],
  );
  const currencies = useMemo(() => currenciesUsed(invoices), [invoices]);
  const narrowed = query.search.trim() !== "" || activeFilterCount(query) > 0;
  // A total is only honest when every invoice shown has a dollar value to add up.
  const totalUsd = shown.every((i) => i.usd !== null) ? shown.reduce((sum, i) => sum + (i.usd ?? 0), 0) : null;
  const clear = () => setQuery({ ...DEFAULT_QUERY, status: query.status });
  return (
    <section className="space-y-3">
      <InvoiceFilters
        query={query}
        onChange={setQuery}
        counts={counts}
        statuses={recurring ? STATUSES : CLIENT_STATUSES}
        currencies={currencies}
      />
      {query.status === "recurring" && recurring ? (
        <RecurringList recurring={recurring} onChanged={onChanged ?? (() => {})} />
      ) : query.status === "scheduled" && scheduled ? (
        <ScheduledList scheduled={scheduled} onChanged={onChanged ?? (() => {})} />
      ) : shown.length === 0 ? (
        <div className="space-y-1 py-6 text-center">
          <p className="text-sm text-muted">{narrowed ? "No invoices match these filters." : "Nothing here."}</p>
          {narrowed && <TextButton onClick={clear}>Clear search and filters</TextButton>}
        </div>
      ) : (
        <>
          <div className="flex min-h-9 items-center justify-between gap-3 px-1">
            <p className="text-caption text-muted tabular-nums">
              {shown.length} {shown.length === 1 ? "invoice" : "invoices"}
              {totalUsd !== null && totalUsd > 0 && <> · {formatMoney(totalUsd, currency, fx)}</>}
            </p>
            {narrowed && (
              <TextButton className="text-caption" onClick={clear}>
                Clear
              </TextButton>
            )}
          </div>
          <Card as="div" padding="none">
            <ul className="divide-y divide-line">
              {shown.map((inv) => {
                const late = daysOverdue(inv, today);
                return (
                  <li key={inv.id} className="relative transition-colors hover:bg-subtle">
                    {/* The link covers the whole row; Remind sits above it, since a button can't sit inside an <a>. */}
                    <Link href={`/i/${inv.id}`} aria-label={`${inv.number} for ${inv.clientName}`} className="absolute inset-0" />
                    <div className="pointer-events-none relative flex items-start justify-between gap-3 p-4">
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{inv.clientName}</p>
                        <p className="mt-1 text-label text-muted tabular-nums">
                          {inv.number} · {new Date(inv.createdAt).toLocaleDateString()}
                          {inv.sentBy === "recurring" ? " · Recurring" : inv.sentBy === "schedule" ? " · Scheduled" : ""}
                          {inv.status === "unpaid" && <> · {inv.viewedAt ? `Viewed ${timeAgo(inv.viewedAt)}` : "Not opened yet"}</>}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1 text-right">
                        <p className="font-semibold tabular-nums">{formatFiat(inv.total, inv.currency)}</p>
                        {late > 0 ? (
                          <>
                            <p className="text-label whitespace-nowrap text-accent tabular-nums">
                              {late === 1 ? "1 day overdue" : `${late} days overdue`}
                            </p>
                            <RemindMenu
                              inv={inv}
                              clientEmail={inv.clientEmail}
                              appearance="link"
                              className="pointer-events-auto relative"
                            />
                          </>
                        ) : inv.payment ? (
                          <p className="font-mono text-xs">
                            <CoinAmount units={inv.payment.amount} asset={inv.payment.asset as "NIM" | "USDT"} />
                          </p>
                        ) : (
                          <StatusBadge status={inv.status} dueDate={inv.dueDate} />
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
        </>
      )}
    </section>
  );
}

function RecurringList({ recurring, onChanged }: { recurring: PublicRecurringInvoice[]; onChanged: () => void }) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  async function runAction(rec: PublicRecurringInvoice, action: ScheduleAction) {
    if (action === "cancel" && !confirm(`Cancel the recurring invoice for ${rec.clientName}? Past invoices will stay untouched.`)) {
      return;
    }
    setBusyId(`${rec.id}:${action}`);
    try {
      const res = await patchSchedule(rec.id, { action });
      if (action === "issue_now" && res.invoice) {
        toast.success(`Issued ${res.invoice.number}`, {
          description: `${rec.clientEmail ? `Emailed to ${rec.clientEmail}.` : `Ready to share with ${rec.clientName}.`} Next invoice on ${res.recurring.nextRunDate}.`,
        });
      } else if (action === "pause") {
        toast.success("Schedule paused", { description: `No new invoices will be created for ${rec.clientName} until you resume.` });
      } else if (action === "resume") {
        toast.success("Schedule resumed", { description: `Next invoice on ${res.recurring.nextRunDate}.` });
      } else if (action === "cancel") {
        toast.success("Schedule cancelled");
      }
      onChanged();
    } catch (e) {
      toast.error("Couldn't update schedule", { description: (e as Error).message });
    } finally {
      setBusyId(null);
    }
  }

  if (recurring.length === 0) {
    return (
      <EmptyState
        title="No recurring invoices yet"
        description="Bill retainers, subscriptions and regular clients automatically on a weekly, monthly or yearly schedule."
        action={
          <LinkButton href="/new?recurring=1" variant="secondary" size="sm">
            Create a recurring invoice
          </LinkButton>
        }
      />
    );
  }

  return (
    <section className="space-y-3">
      <Card as="div" padding="none">
        <ul className="divide-y divide-line">
          {recurring.map((rec) => {
            const meta = INTERVAL_LABELS[rec.interval] ?? INTERVAL_LABELS.monthly;
            const active = rec.status === "active";
            const paused = rec.status === "paused";
            return (
              <li key={rec.id} className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{rec.clientName}</p>
                    <p className="font-mono text-xs text-muted">
                      {meta.badge} · {rec.generatedCount} {rec.generatedCount === 1 ? "invoice" : "invoices"} sent
                    </p>
                    <p className="mt-1 font-mono text-xs text-muted">
                      {active
                        ? `Next invoice: ${new Date(rec.nextRunDate + "T00:00:00").toLocaleDateString()}`
                        : paused
                          ? "Paused"
                          : rec.cancelledBy === "client"
                            ? "Unsubscribed by client"
                            : "Cancelled"}
                      {rec.clientEmail ? ` · ${rec.clientEmail}` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1 text-right">
                    <p className="font-semibold tabular-nums">
                      {formatFiat(rec.total, rec.currency)}
                      <span className="font-mono text-xs font-normal text-muted">/{meta.per}</span>
                    </p>
                    <Badge variant={active ? "solid" : "muted"}>{rec.status}</Badge>
                  </div>
                </div>
                {rec.items.length > 0 && (
                  <p className="truncate text-xs text-muted">
                    {rec.items.map((it) => (it.quantity > 1 ? `${it.quantity}× ${it.description}` : it.description)).join(", ")}
                  </p>
                )}
                {editing === rec.id && (
                  <ChangeDate
                    rec={rec}
                    label="Next invoice on"
                    onClose={() => setEditing(null)}
                    onDone={() => {
                      setEditing(null);
                      onChanged();
                    }}
                  />
                )}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {rec.lastInvoiceId && (
                    <LinkButton href={`/i/${rec.lastInvoiceId}`} variant="secondary" size="sm">
                      Latest invoice
                    </LinkButton>
                  )}
                  {rec.status !== "cancelled" && (
                    <>
                      <Button
                        variant="secondary"
                        size="sm"
                        loading={busyId === `${rec.id}:issue_now`}
                        disabled={busyId !== null}
                        onClick={() => runAction(rec, "issue_now")}
                      >
                        Issue now
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        loading={busyId === `${rec.id}:${active ? "pause" : "resume"}`}
                        disabled={busyId !== null}
                        onClick={() => runAction(rec, active ? "pause" : "resume")}
                      >
                        {active ? "Pause" : "Resume"}
                      </Button>
                      {active && editing !== rec.id && (
                        <Button variant="ghost" size="sm" disabled={busyId !== null} onClick={() => setEditing(rec.id)}>
                          Change date
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        loading={busyId === `${rec.id}:cancel`}
                        disabled={busyId !== null}
                        onClick={() => runAction(rec, "cancel")}
                      >
                        Cancel
                      </Button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
      <p className="text-xs text-muted">
        Each cycle creates a new invoice with its own number and emails it to your client (when an address is saved) and to you. Clients
        always pay at the live NIM or USDT rate when they open the invoice.{" "}
        <TextLink href="/new?recurring=1">New recurring invoice</TextLink>
      </p>
    </section>
  );
}

/** Inline "Change date": a date field (tomorrow at the earliest) with Save and Keep. */
function ChangeDate({
  rec,
  label,
  onDone,
  onClose,
}: {
  rec: PublicRecurringInvoice;
  label: string;
  onDone: () => void;
  onClose: () => void;
}) {
  const [day, setDay] = useState(rec.nextRunDate);
  const [busy, setBusy] = useState(false);
  const [tomorrow] = useState(() => {
    const d = new Date(utcToday() + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  });
  // A scheduled invoice can't go out after its own due date.
  const last = latestSendOn();
  const max = rec.interval === "once" && rec.dueDate && rec.dueDate < last ? rec.dueDate : last;
  return (
    <form
      className="space-y-2 rounded-2xl bg-subtle p-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          const res = await patchSchedule(rec.id, { action: "reschedule", sendOn: day });
          toast.success("Date changed", { description: `${label}: ${showDate(res.recurring.nextRunDate)}.` });
          onDone();
        } catch (err) {
          toast.error("Couldn't change the date", { description: (err as Error).message });
          setBusy(false);
        }
      }}
    >
      <Field label={label} htmlFor={`day-${rec.id}`}>
        <Input id={`day-${rec.id}`} type="date" value={day} min={tomorrow} max={max} required onChange={(e) => setDay(e.target.value)} />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" loading={busy} disabled={day === rec.nextRunDate}>
          Save date
        </Button>
        <Button variant="ghost" size="sm" onClick={onClose} disabled={busy}>
          Keep {showDate(rec.nextRunDate)}
        </Button>
      </div>
    </form>
  );
}

/** One-off invoices waiting for their send date: send early, change the day, or cancel. */
function ScheduledList({ scheduled, onChanged }: { scheduled: PublicRecurringInvoice[]; onChanged: () => void }) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  async function runAction(rec: PublicRecurringInvoice, action: "issue_now" | "cancel") {
    if (
      action === "cancel" &&
      !confirm(`Cancel the invoice for ${rec.clientName} scheduled for ${showDate(rec.nextRunDate)}? Nothing will be sent.`)
    ) {
      return;
    }
    setBusyId(`${rec.id}:${action}`);
    try {
      const res = await patchSchedule(rec.id, { action });
      if (action === "issue_now" && res.invoice) {
        toast.success(`Sent ${res.invoice.number}`, {
          description: rec.clientEmail ? `Emailed to ${rec.clientEmail}.` : `Ready to share with ${rec.clientName}.`,
        });
      } else {
        toast.success("Scheduled invoice cancelled", { description: `Nothing will be sent to ${rec.clientName}.` });
      }
      onChanged();
    } catch (e) {
      toast.error("Couldn't update the scheduled invoice", { description: (e as Error).message });
    } finally {
      setBusyId(null);
    }
  }

  if (scheduled.length === 0) {
    return (
      <EmptyState
        title="No scheduled invoices"
        description="Pick a later day under Send on when you create an invoice. NimBill creates it and emails your client on that day."
        action={
          <LinkButton href="/new" variant="secondary" size="sm">
            Schedule an invoice
          </LinkButton>
        }
      />
    );
  }

  const sorted = [...scheduled].sort((a, b) => a.nextRunDate.localeCompare(b.nextRunDate));
  return (
    <section className="space-y-3">
      <Card as="div" padding="none">
        <ul className="divide-y divide-line">
          {sorted.map((rec) => (
            <li key={rec.id} className="space-y-3 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{rec.clientName}</p>
                  <p className="font-mono text-xs text-muted">
                    Sends {showDate(rec.nextRunDate)}
                    {rec.dueDate ? ` · due ${showDate(rec.dueDate)}` : ""}
                  </p>
                  {rec.clientEmail && <p className="mt-1 truncate font-mono text-xs text-muted">{rec.clientEmail}</p>}
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1 text-right">
                  <p className="font-semibold tabular-nums">{formatFiat(rec.total, rec.currency)}</p>
                  <Badge variant="muted">scheduled</Badge>
                </div>
              </div>
              {rec.items.length > 0 && (
                <p className="truncate text-xs text-muted">
                  {rec.items.map((it) => (it.quantity > 1 ? `${it.quantity}× ${it.description}` : it.description)).join(", ")}
                </p>
              )}
              {editing === rec.id ? (
                <ChangeDate
                  rec={rec}
                  label="Send on"
                  onClose={() => setEditing(null)}
                  onDone={() => {
                    setEditing(null);
                    onChanged();
                  }}
                />
              ) : (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={busyId === `${rec.id}:issue_now`}
                    disabled={busyId !== null}
                    onClick={() => runAction(rec, "issue_now")}
                  >
                    Send now
                  </Button>
                  <Button variant="ghost" size="sm" disabled={busyId !== null} onClick={() => setEditing(rec.id)}>
                    Change date
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    loading={busyId === `${rec.id}:cancel`}
                    disabled={busyId !== null}
                    onClick={() => runAction(rec, "cancel")}
                  >
                    Cancel
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </Card>
      <p className="text-xs text-muted">
        Nothing reaches your client before the day you picked. Then NimBill gives the invoice its number, emails it to your client and tells
        you it went out. Your client pays at the live NIM or USDT rate when they open it.
      </p>
    </section>
  );
}

type ClientRow = { name: string; count: number; paidUsd: number; openUsd: number; overdue: number; latest: OwnInvoice | null };

/**
 * Everyone you have billed, biggest first, plus clients saved for later. Totals are worked out
 * from the invoices; cancelled ones don't count.
 */
function ClientList({ invoices, fx, currency }: Listing) {
  const [book, setBook] = useState<BookClient[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The client whose earnings are being looked at (their name, lower-cased), if any.
  const [open, setOpen] = useState<string | null>(null);
  const loadBook = () =>
    api<{ clients: BookClient[] }>("/api/clients")
      .then((r) => setBook(r.clients))
      .catch((e) => setError((e as Error).message));
  useEffect(() => {
    loadBook();
  }, []);
  const savedByKey = useMemo(() => new Map(book.filter((c) => c.saved).map((c) => [c.name.toLowerCase(), c])), [book]);

  async function toggleSaved(c: ClientRow) {
    const key = c.name.toLowerCase();
    const saved = savedByKey.get(key);
    setBusy(key);
    setError(null);
    try {
      if (saved) await api(`/api/clients/${saved.id}`, { method: "DELETE" });
      else await api("/api/clients", { body: { name: c.name, email: c.latest?.clientEmail ?? "" } });
      await loadBook();
    } catch (e) {
      // The list's own loading error stays inline; a failed save or remove pops up.
      toast.error(saved ? `Couldn't remove ${c.name}` : `Couldn't save ${c.name}`, { description: (e as Error).message });
    } finally {
      setBusy(null);
    }
  }

  const clients = useMemo(() => {
    const m = new Map<string, ClientRow>();
    const today = localDate();
    // Newest first, so the first invoice seen for a client is their latest.
    for (const i of invoices) {
      if (i.status === "cancelled" || i.status === "expired") continue;
      const key = i.clientName.trim().toLowerCase();
      const c = m.get(key) ?? { name: i.clientName.trim(), count: 0, paidUsd: 0, openUsd: 0, overdue: 0, latest: i };
      c.count += 1;
      if (i.status === "paid") c.paidUsd += i.usd ?? 0;
      else c.openUsd += i.usd ?? 0;
      if (isOverdue(i, today)) c.overdue += 1;
      m.set(key, c);
    }
    // Saved clients that have no invoice yet still belong in the list.
    for (const [key, c] of savedByKey) {
      if (!m.has(key)) m.set(key, { name: c.name, count: 0, paidUsd: 0, openUsd: 0, overdue: 0, latest: null });
    }
    return [...m.values()].sort((a, b) => b.paidUsd + b.openUsd - (a.paidUsd + a.openUsd));
  }, [invoices, savedByKey]);
  const money = (usd: number) => formatMoney(usd, currency, fx);

  if (clients.length === 0) return <p className="py-6 text-center text-sm text-muted">No clients yet.</p>;
  const opened = open === null ? null : clients.find((c) => c.name.toLowerCase() === open);
  if (opened) {
    return (
      <ClientDetail
        client={opened}
        invoices={invoices.filter((i) => i.clientName.trim().toLowerCase() === open)}
        fx={fx}
        currency={currency}
        onBack={() => setOpen(null)}
      />
    );
  }
  return (
    <section className="space-y-3">
      <Card as="div" padding="none">
        <ul className="divide-y divide-line">
          {clients.map((c) => (
            <li key={c.name} className="flex items-start justify-between gap-3 p-4">
              <div className="min-w-0">
                <button
                  type="button"
                  onClick={() => setOpen(c.name.toLowerCase())}
                  className="block max-w-full truncate text-left font-semibold underline decoration-1 underline-offset-4 hover:decoration-2"
                >
                  {c.name}
                </button>
                <p className="font-mono text-xs text-muted">
                  {c.latest
                    ? `${c.count} ${c.count === 1 ? "invoice" : "invoices"} · last ${new Date(c.latest.createdAt).toLocaleDateString()}`
                    : "No invoices yet"}
                </p>
                <p className="mt-1 flex flex-wrap items-center gap-x-4 text-sm">
                  {c.latest && (
                    <TextLink href={`/new?from=${c.latest.id}`} muted>
                      Invoice again
                    </TextLink>
                  )}
                  <TextButton disabled={busy === c.name.toLowerCase()} onClick={() => toggleSaved(c)}>
                    {savedByKey.has(c.name.toLowerCase()) ? "Saved ✓ · remove" : "Save for later"}
                  </TextButton>
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className="font-semibold tabular-nums">{money(c.paidUsd)}</p>
                <p className="font-mono text-xs text-muted">paid</p>
                {c.openUsd > 0 && (
                  <p className="mt-1 font-mono text-xs">
                    {money(c.openUsd)} {c.overdue > 0 ? "overdue" : "owed"}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      </Card>
      {error && <Alert kind="error">{error}</Alert>}
      <p className="text-xs text-muted">
        Tap a client to see everything they have paid you. Saved clients can be picked from a list when you create an invoice. Totals are
        shown in {fx ? currency : "US dollars"}, converted at today&apos;s rate. Invoices with the same client name are grouped.
      </p>
    </section>
  );
}

/** One client: what they have paid over time, what they still owe, and their invoices. */
function ClientDetail({
  client,
  invoices,
  fx,
  currency,
  onBack,
}: {
  client: ClientRow;
  invoices: OwnInvoice[];
  fx: Fx | null;
  currency: string;
  onBack: () => void;
}) {
  const points = useMemo<EarningPoint[]>(
    () =>
      invoices
        .filter((i) => i.status === "paid" && i.payment)
        .map((i) => ({
          at: i.payment!.paidAt,
          usd: i.usd ?? 0,
          asset: i.payment!.asset as "NIM" | "USDT",
          amount: i.payment!.amount,
          client: i.clientName,
        })),
    [invoices],
  );
  const whole = (usd: number) => formatMoney(usd, currency, fx, { whole: true });
  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="min-w-0 truncate text-title">{client.name}</h2>
        <TextButton className="shrink-0" onClick={onBack}>
          ← All clients
        </TextButton>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Stat label="Paid you" value={whole(client.paidUsd)} sub={`${points.length} ${points.length === 1 ? "payment" : "payments"}`} />
        <Stat
          label={client.overdue > 0 ? "Overdue" : "Owes you"}
          value={whole(client.openUsd)}
          sub={`${client.count} ${client.count === 1 ? "invoice" : "invoices"} in total`}
        />
      </div>
      <EarningsCard points={points} fx={fx} currency={currency} defaultRange="1y" single />
      {client.latest && (
        <LinkButton href={`/new?from=${client.latest.id}`} variant="secondary" block>
          Invoice {client.name} again
        </LinkButton>
      )}
      {invoices.length > 0 && <InvoiceList invoices={invoices} fx={fx} currency={currency} />}
    </section>
  );
}

function ExportCard() {
  const [range, setRange] = useState<(typeof EXPORT_RANGES)[number]["value"]>("all");
  return (
    <Card tone="subtle" className="space-y-3">
      <Field
        label="Export payments"
        htmlFor="export-range"
        hint="A CSV file of paid invoices with amounts, rates and transactions, for your records."
      >
        <Dropdown id="export-range" labels="name" options={EXPORT_RANGES} value={range} onChange={setRange} />
      </Field>
      <AnchorButton href={`/api/invoices/export?range=${range}`} download variant="secondary" block>
        Download CSV
      </AnchorButton>
    </Card>
  );
}
