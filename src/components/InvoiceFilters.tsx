"use client";
import { useId, useState, type ReactNode } from "react";
import { Dropdown, Field, Input, SheetPicker, TextButton, cx } from "@/components/ui";
import { activeFilterCount, DATE_RANGES, DEFAULT_QUERY, SORT_ORDERS, type InvoiceQuery, type StatusFilter } from "@/lib/invoice-filters";

const STATUS_LABELS: Record<StatusFilter, string> = {
  all: "All",
  unpaid: "Unpaid",
  overdue: "Overdue",
  paid: "Paid",
  cancelled: "Cancelled",
  expired: "Expired",
  scheduled: "Scheduled",
  recurring: "Recurring",
};

/**
 * The bar above the invoice list: a search field, a Filters button (dates, currency, order) and a
 * row of status chips with counts. Chips with nothing in them are left out, except the ones that
 * always mean something (All, Unpaid, Paid, and Scheduled / Recurring where offered).
 */
export function InvoiceFilters({
  query,
  onChange,
  counts,
  statuses,
  currencies,
}: {
  query: InvoiceQuery;
  onChange: (q: InvoiceQuery) => void;
  counts: Partial<Record<StatusFilter, number>>;
  /** The chips to offer, in order. */
  statuses: readonly StatusFilter[];
  /** Currencies on the invoices; the currency filter shows only when there are two or more. */
  currencies: readonly string[];
}) {
  const panelId = useId();
  const searchId = useId();
  const active = activeFilterCount(query);
  const [open, setOpen] = useState(false);
  const set = (patch: Partial<InvoiceQuery>) => onChange({ ...query, ...patch });

  const always: StatusFilter[] = ["all", "unpaid", "paid", "scheduled", "recurring"];
  const sheetOptions = statuses
    .filter((s) => always.includes(s) || (counts[s] ?? 0) > 0 || s === query.status)
    .map((s) => ({ value: s, label: <ChipLabel text={STATUS_LABELS[s]} count={counts[s]} /> }));

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <label htmlFor={searchId} className="sr-only">
            Search invoices
          </label>
          <svg
            aria-hidden
            viewBox="0 0 20 20"
            className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-muted"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
          >
            <circle cx="8.5" cy="8.5" r="5.5" />
            <path d="M13 13l4 4" />
          </svg>
          <Input
            id={searchId}
            type="search"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            placeholder="Client, number or item"
            value={query.search}
            onChange={(e) => set({ search: e.target.value })}
            className="pl-11 [&::-webkit-search-cancel-button]:cursor-pointer"
          />
        </div>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((o) => !o)}
          className={cx(
            "inline-flex min-h-12 shrink-0 items-center gap-2 rounded-full border px-4 font-medium transition-[background-color,border-color,color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
            open || active > 0
              ? "border-ink bg-ink text-paper hover:bg-ink-soft"
              : "border-edge bg-paper text-ink hover:border-ink hover:bg-subtle",
          )}
        >
          <svg
            aria-hidden
            viewBox="0 0 20 20"
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
          >
            <path d="M3 5h14M6 10h8M9 15h2" />
          </svg>
          <span>Filters</span>
          {active > 0 && (
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-paper px-1.5 text-caption font-medium text-ink tabular-nums">
              {active}
              <span className="sr-only"> on</span>
            </span>
          )}
        </button>
      </div>

      <SheetPicker label="Status" options={sheetOptions} value={query.status} onChange={(status) => set({ status })} />

      {open && (
        <div id={panelId} className="space-y-4 rounded-2xl bg-subtle p-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label="Created" size="sm">
              <Dropdown aria-label="Created" labels="name" options={DATE_RANGES} value={query.range} onChange={(range) => set({ range })} />
            </Field>
            {currencies.length > 1 && (
              <Field label="Currency" size="sm">
                <Dropdown
                  aria-label="Currency"
                  labels="name"
                  options={[{ value: "all", label: "All" }, ...currencies.map((c) => ({ value: c, label: c }))]}
                  value={query.currency}
                  onChange={(currency) => set({ currency })}
                />
              </Field>
            )}
            <Field label="Order" size="sm" className={currencies.length > 1 ? "col-span-2 sm:col-span-1" : undefined}>
              <Dropdown aria-label="Order" labels="name" options={SORT_ORDERS} value={query.sort} onChange={(sort) => set({ sort })} />
            </Field>
          </div>
          {query.range === "custom" && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="From" htmlFor={`${panelId}-from`} size="sm">
                <Input
                  id={`${panelId}-from`}
                  type="date"
                  value={query.from}
                  max={query.to || undefined}
                  onChange={(e) => set({ from: e.target.value })}
                />
              </Field>
              <Field label="To" htmlFor={`${panelId}-to`} size="sm">
                <Input
                  id={`${panelId}-to`}
                  type="date"
                  value={query.to}
                  min={query.from || undefined}
                  onChange={(e) => set({ to: e.target.value })}
                />
              </Field>
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <TextButton
              disabled={active === 0}
              onClick={() =>
                set({ range: DEFAULT_QUERY.range, from: "", to: "", currency: DEFAULT_QUERY.currency, sort: DEFAULT_QUERY.sort })
              }
            >
              Reset
            </TextButton>
            <TextButton onClick={() => setOpen(false)}>Done</TextButton>
          </div>
        </div>
      )}
    </div>
  );
}

function ChipLabel({ text, count }: { text: string; count?: number }): ReactNode {
  return (
    <span className="inline-flex items-center gap-1.5">
      {text}
      {count !== undefined && <span className="tabular-nums opacity-60">{count}</span>}
    </span>
  );
}
