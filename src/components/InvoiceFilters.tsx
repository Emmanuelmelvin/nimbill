"use client";
import { useEffect, useId, useRef } from "react";
import { Field, Input, Select, TextButton, cx } from "@/components/ui";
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
 * The bar above the invoice list: a search field and a Filters button.
 * The Filters button opens a bottom sheet containing:
 *   - Status (All / Unpaid / Overdue / Paid / Cancelled / Expired / Scheduled / Recurring)
 *   - Created date range, currency, sort order, and custom date range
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
  statuses: readonly StatusFilter[];
  currencies: readonly string[];
}) {
  const searchId = useId();
  const panelId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const active = activeFilterCount(query);
  const set = (patch: Partial<InvoiceQuery>) => onChange({ ...query, ...patch });

  const openSheet = () => dialog.current?.showModal();
  const closeSheet = () => dialog.current?.close();

  // Close on backdrop click
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    const onBackdrop = (e: MouseEvent) => { if (e.target === d) d.close(); };
    d.addEventListener("click", onBackdrop);
    return () => d.removeEventListener("click", onBackdrop);
  }, []);

  const always: StatusFilter[] = ["all", "unpaid", "paid", "scheduled", "recurring"];
  const visibleStatuses = statuses.filter(
    (s) => always.includes(s) || (counts[s] ?? 0) > 0 || s === query.status,
  );

  return (
    <div className="space-y-3">
      {/* Search + Filters row */}
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <label htmlFor={searchId} className="sr-only">Search invoices</label>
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

        {/* Filters trigger */}
        <button
          type="button"
          onClick={openSheet}
          className={cx(
            "inline-flex min-h-12 shrink-0 items-center gap-2 rounded-full border px-4 font-medium transition-[background-color,border-color,color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
            active > 0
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
              <span className="sr-only"> active</span>
            </span>
          )}
        </button>
      </div>

      {/* Bottom-sheet filter panel */}
      <dialog
        ref={dialog}
        aria-labelledby={`${panelId}-title`}
        className={cx(
          "fixed m-0 mt-auto w-full max-w-none rounded-t-3xl border-t border-line bg-paper p-0 text-ink",
          "sheet-up backdrop:bg-black/60 sm:m-auto sm:max-w-sm sm:rounded-3xl sm:border",
        )}
      >
        <div className="pb-[max(1.5rem,var(--safe-area-inset-bottom,0px),env(safe-area-inset-bottom,0px))]">
          {/* Drag handle */}
          <div className="flex justify-center pt-3 pb-1" aria-hidden>
            <span className="h-1 w-10 rounded-full bg-edge" />
          </div>

          {/* Title row */}
          <div className="flex items-center justify-between px-6 py-3">
            <p id={`${panelId}-title`} className="text-base font-semibold">Filters</p>
            {active > 0 && (
              <TextButton
                onClick={() =>
                  set({
                    status: DEFAULT_QUERY.status,
                    range: DEFAULT_QUERY.range,
                    from: "",
                    to: "",
                    currency: DEFAULT_QUERY.currency,
                    sort: DEFAULT_QUERY.sort,
                  })
                }
              >
                Reset all
              </TextButton>
            )}
          </div>

          {/* Status section */}
          <div className="border-t border-line">
            <p className="px-6 pt-4 pb-2 text-label font-medium text-muted">Status</p>
            <ul>
              {visibleStatuses.map((s, i) => {
                const on = s === query.status;
                const count = counts[s];
                return (
                  <li key={s} className={cx(i > 0 && "border-t border-line")}>
                    <button
                      type="button"
                      onClick={() => set({ status: s })}
                      className="flex w-full items-center justify-between px-6 py-3.5 text-left text-base transition-colors duration-150 hover:bg-subtle"
                    >
                      <span className={on ? "font-medium" : undefined}>{STATUS_LABELS[s]}</span>
                      <span className="flex items-center gap-3">
                        {count !== undefined && (
                          <span className="tabular-nums text-sm text-muted">{count}</span>
                        )}
                        {on ? (
                          <svg
                            aria-hidden
                            viewBox="0 0 16 16"
                            className="h-5 w-5 shrink-0 text-accent"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.25"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M3.5 8.5l3 3 6-6.5" />
                          </svg>
                        ) : (
                          <span className="h-5 w-5 shrink-0" aria-hidden />
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Date / currency / sort section */}
          <div className="border-t border-line px-6 pt-4 pb-2">
            <p className="pb-3 text-label font-medium text-muted">More filters</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Field label="Created" size="sm">
                <Select
                  aria-label="Created"
                  value={query.range}
                  onChange={(e) => set({ range: e.target.value as InvoiceQuery["range"] })}
                >
                  {DATE_RANGES.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </Select>
              </Field>
              {currencies.length > 1 && (
                <Field label="Currency" size="sm">
                  <Select
                    aria-label="Currency"
                    value={query.currency}
                    onChange={(e) => set({ currency: e.target.value })}
                  >
                    <option value="all">All</option>
                    {currencies.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </Select>
                </Field>
              )}
              <Field label="Order" size="sm" className={currencies.length > 1 ? "col-span-2 sm:col-span-1" : undefined}>
                <Select
                  aria-label="Order"
                  value={query.sort}
                  onChange={(e) => set({ sort: e.target.value as InvoiceQuery["sort"] })}
                >
                  {SORT_ORDERS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </Select>
              </Field>
            </div>
            {query.range === "custom" && (
              <div className="mt-3 grid grid-cols-2 gap-3">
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
          </div>

          {/* Done */}
          <div className="flex justify-end px-6 pt-2">
            <TextButton muted={false} onClick={closeSheet}>Done</TextButton>
          </div>
        </div>
      </dialog>
    </div>
  );
}
