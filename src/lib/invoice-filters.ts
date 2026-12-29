// Filtering and sorting the invoice list (the Invoices tab, and one client's invoices).
// Pure functions so they can be tested without a browser: dates are "YYYY-MM-DD" local days.

/** What an invoice needs for the filters. `OwnInvoice` on the Invoices page has all of it. */
export type FilterableInvoice = {
  number: string;
  nimbillNumber?: string;
  clientName: string;
  clientEmail?: string | null;
  items?: readonly { description: string }[];
  /** "unpaid", "paid", "cancelled" or "expired". */
  status: string;
  dueDate: string | null;
  createdAt: string;
  currency: string;
  total: string;
  usd?: number | null;
};

/** The status chips. "scheduled" and "recurring" aren't statuses: they switch to those lists. */
export type StatusFilter = "all" | "unpaid" | "overdue" | "paid" | "cancelled" | "expired" | "scheduled" | "recurring";
export type DateRange = "any" | "30d" | "90d" | "1y" | "custom";
export type SortOrder = "newest" | "oldest" | "amount" | "due";

export type InvoiceQuery = {
  status: StatusFilter;
  search: string;
  range: DateRange;
  /** Only with range "custom": the first and last day, either may be empty. */
  from: string;
  to: string;
  /** "all" or a currency code. */
  currency: string;
  sort: SortOrder;
};

export const DEFAULT_QUERY: InvoiceQuery = {
  status: "all",
  search: "",
  range: "any",
  from: "",
  to: "",
  currency: "all",
  sort: "newest",
};

export const DATE_RANGES: readonly { value: DateRange; label: string }[] = [
  { value: "any", label: "Any time" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "1y", label: "Last 12 months" },
  { value: "custom", label: "Pick dates" },
];

export const SORT_ORDERS: readonly { value: SortOrder; label: string }[] = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "amount", label: "Biggest amount first" },
  { value: "due", label: "Due soonest first" },
];

export const isOverdue = (i: Pick<FilterableInvoice, "status" | "dueDate">, today: string) =>
  i.status === "unpaid" && !!i.dueDate && i.dueDate < today;

/** The local day ("YYYY-MM-DD") of an ISO timestamp. */
export function dayOf(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** `today` moved back by whole days, as "YYYY-MM-DD". */
function daysBefore(today: string, days: number): string {
  const [y, m, d] = today.split("-").map(Number);
  const back = new Date(y, m - 1, d - days);
  return `${back.getFullYear()}-${String(back.getMonth() + 1).padStart(2, "0")}-${String(back.getDate()).padStart(2, "0")}`;
}

/** The first and last day a range covers (inclusive); empty means open-ended. */
export function rangeBounds(q: Pick<InvoiceQuery, "range" | "from" | "to">, today: string): { from: string; to: string } {
  switch (q.range) {
    case "30d":
      return { from: daysBefore(today, 29), to: "" };
    case "90d":
      return { from: daysBefore(today, 89), to: "" };
    case "1y":
      return { from: daysBefore(today, 364), to: "" };
    case "custom":
      // Swapped dates still mean the days between them.
      return q.from && q.to && q.from > q.to ? { from: q.to, to: q.from } : { from: q.from, to: q.to };
    default:
      return { from: "", to: "" };
  }
}

export function matchesStatus(i: FilterableInvoice, status: StatusFilter, today: string): boolean {
  if (status === "all") return true;
  if (status === "overdue") return isOverdue(i, today);
  return i.status === status;
}

/** Client name, invoice number, client email or a line item, ignoring case, spaces at the ends and a leading "#". */
export function matchesSearch(i: FilterableInvoice, search: string): boolean {
  const s = search.trim().replace(/^#/, "").toLowerCase();
  if (!s) return true;
  const fields = [i.clientName, i.number, i.nimbillNumber ?? "", i.clientEmail ?? "", ...(i.items ?? []).map((it) => it.description)];
  return fields.some((f) => f.toLowerCase().includes(s));
}

/** Everything but the status chip: search, dates and currency. */
export function matchesRefinements(i: FilterableInvoice, q: InvoiceQuery, today: string): boolean {
  if (!matchesSearch(i, q.search)) return false;
  if (q.currency !== "all" && i.currency !== q.currency) return false;
  const { from, to } = rangeBounds(q, today);
  if (from || to) {
    const day = dayOf(i.createdAt);
    if (from && day < from) return false;
    if (to && day > to) return false;
  }
  return true;
}

/** A comparable size for "biggest first": dollars when known, otherwise the amount in its own currency. */
const size = (i: FilterableInvoice) => i.usd ?? (Number(i.total) || 0);

export function sortInvoices<T extends FilterableInvoice>(list: readonly T[], sort: SortOrder): T[] {
  const out = [...list];
  const newest = (a: T, b: T) => b.createdAt.localeCompare(a.createdAt);
  switch (sort) {
    case "oldest":
      return out.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    case "amount":
      return out.sort((a, b) => size(b) - size(a) || newest(a, b));
    case "due":
      // Open invoices with a due date first (soonest, so the most overdue lead), then the rest, newest first.
      return out.sort((a, b) => {
        const ad = a.status === "unpaid" && a.dueDate ? a.dueDate : null;
        const bd = b.status === "unpaid" && b.dueDate ? b.dueDate : null;
        if (ad && bd) return ad.localeCompare(bd) || newest(a, b);
        if (ad) return -1;
        if (bd) return 1;
        return newest(a, b);
      });
    default:
      return out.sort(newest);
  }
}

export function filterInvoices<T extends FilterableInvoice>(list: readonly T[], q: InvoiceQuery, today: string): T[] {
  return sortInvoices(
    list.filter((i) => matchesStatus(i, q.status, today) && matchesRefinements(i, q, today)),
    q.sort,
  );
}

const STATUS_KEYS = new Set(["unpaid", "paid", "cancelled", "expired"]);

/** How many invoices each status chip would show with the other filters as they are. */
export function countByStatus(list: readonly FilterableInvoice[], q: InvoiceQuery, today: string): Record<StatusFilter, number> {
  const counts: Record<StatusFilter, number> = {
    all: 0,
    unpaid: 0,
    overdue: 0,
    paid: 0,
    cancelled: 0,
    expired: 0,
    scheduled: 0,
    recurring: 0,
  };
  for (const i of list) {
    if (!matchesRefinements(i, q, today)) continue;
    counts.all += 1;
    if (STATUS_KEYS.has(i.status)) counts[i.status as StatusFilter] += 1;
    if (isOverdue(i, today)) counts.overdue += 1;
  }
  return counts;
}

/** How many choices behind the Filters button differ from the defaults (status, dates, currency, order). */
export function activeFilterCount(q: InvoiceQuery): number {
  const datesSet = q.range !== "any" && (q.range !== "custom" || !!q.from || !!q.to);
  return (q.status !== "all" ? 1 : 0) + (datesSet ? 1 : 0) + (q.currency !== "all" ? 1 : 0) + (q.sort !== DEFAULT_QUERY.sort ? 1 : 0);
}

/** The currencies used, most-used first, for the currency filter. */
export function currenciesUsed(list: readonly FilterableInvoice[]): string[] {
  const n = new Map<string, number>();
  for (const i of list) n.set(i.currency, (n.get(i.currency) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c]) => c);
}
