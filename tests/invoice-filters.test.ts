// Unit checks for the invoice list's search, filters and order. Run: bun test tests/invoice-filters.test.ts
import { expect, test } from "bun:test";
import {
  activeFilterCount,
  countByStatus,
  currenciesUsed,
  DEFAULT_QUERY,
  filterInvoices,
  rangeBounds,
  type FilterableInvoice,
  type InvoiceQuery,
} from "../src/lib/invoice-filters.ts";

const today = "2026-12-23";
const at = (day: string) => new Date(`${day}T12:00:00`).toISOString();
const inv = (o: Partial<FilterableInvoice> & { number: string }): FilterableInvoice => ({
  clientName: "Acme",
  status: "unpaid",
  dueDate: null,
  createdAt: at("2026-12-20"),
  currency: "USD",
  total: "100.00",
  usd: 100,
  items: [],
  ...o,
});
const list = [
  inv({ number: "INV-001", clientName: "Acme Ltd", status: "paid", createdAt: at("2026-12-22"), usd: 300, total: "300.00" }),
  inv({
    number: "INV-002",
    clientName: "Beta Studio",
    dueDate: "2026-12-10",
    createdAt: at("2026-12-01"),
    items: [{ description: "Logo design" }],
  }),
  inv({
    number: "INV-003",
    clientName: "Acme Ltd",
    dueDate: "2026-12-30",
    currency: "NGN",
    total: "150000",
    usd: 90,
    createdAt: at("2026-10-15"),
  }),
  inv({ number: "INV-004", clientName: "Gamma", status: "cancelled", createdAt: at("2025-11-02"), usd: 50 }),
  inv({
    number: "INV-005",
    clientName: "Delta",
    dueDate: "2026-12-05",
    currency: "NGN",
    total: "500000",
    usd: null,
    createdAt: at("2026-11-20"),
  }),
];
const q = (o: Partial<InvoiceQuery>): InvoiceQuery => ({ ...DEFAULT_QUERY, ...o });
const numbers = (o: Partial<InvoiceQuery>) => filterInvoices(list, q(o), today).map((i) => i.number);

test("no filters: everything, newest first", () => {
  expect(numbers({})).toEqual(["INV-001", "INV-002", "INV-005", "INV-003", "INV-004"]);
});

test("status chips", () => {
  expect(numbers({ status: "paid" })).toEqual(["INV-001"]);
  expect(numbers({ status: "unpaid" })).toEqual(["INV-002", "INV-005", "INV-003"]);
  expect(numbers({ status: "overdue" })).toEqual(["INV-002", "INV-005"]);
  expect(numbers({ status: "cancelled" })).toEqual(["INV-004"]);
});

test("search matches client, number, item and ignores case and a leading #", () => {
  expect(numbers({ search: "acme" })).toEqual(["INV-001", "INV-003"]);
  expect(numbers({ search: " #inv-004 " })).toEqual(["INV-004"]);
  expect(numbers({ search: "LOGO" })).toEqual(["INV-002"]);
  expect(numbers({ search: "nobody" })).toEqual([]);
});

test("date ranges count back from today, inclusive", () => {
  expect(rangeBounds(q({ range: "30d" }), today)).toEqual({ from: "2026-11-24", to: "" });
  expect(numbers({ range: "30d" })).toEqual(["INV-001", "INV-002"]);
  expect(numbers({ range: "90d" })).toEqual(["INV-001", "INV-002", "INV-005", "INV-003"]);
  expect(numbers({ range: "1y" })).toEqual(["INV-001", "INV-002", "INV-005", "INV-003"]);
});

test("picked dates, also when entered the wrong way round", () => {
  expect(numbers({ range: "custom", from: "2026-11-01", to: "2026-12-01" })).toEqual(["INV-002", "INV-005"]);
  expect(numbers({ range: "custom", from: "2026-12-01", to: "2026-11-01" })).toEqual(["INV-002", "INV-005"]);
  expect(numbers({ range: "custom", from: "2026-12-21" })).toEqual(["INV-001"]);
  expect(numbers({ range: "custom" })).toHaveLength(5);
});

test("currency", () => {
  expect(numbers({ currency: "NGN" })).toEqual(["INV-005", "INV-003"]);
  expect(currenciesUsed(list)).toEqual(["USD", "NGN"]);
});

test("orders", () => {
  expect(numbers({ sort: "oldest" })).toEqual(["INV-004", "INV-003", "INV-005", "INV-002", "INV-001"]);
  // Dollars when known; INV-005 has none, so its own amount (500000) counts.
  expect(numbers({ sort: "amount" })[0]).toBe("INV-005");
  expect(numbers({ sort: "amount", currency: "USD" })).toEqual(["INV-001", "INV-002", "INV-004"]);
  // Open invoices by due date (most overdue first), then the rest newest first.
  expect(numbers({ sort: "due" })).toEqual(["INV-005", "INV-002", "INV-003", "INV-001", "INV-004"]);
});

test("chip counts follow the other filters", () => {
  const all = countByStatus(list, q({}), today);
  expect(all).toMatchObject({ all: 5, unpaid: 3, overdue: 2, paid: 1, cancelled: 1, expired: 0 });
  const acme = countByStatus(list, q({ search: "acme", status: "paid" }), today);
  expect(acme).toMatchObject({ all: 2, unpaid: 1, overdue: 0, paid: 1 });
});

test("the Filters button counts status, dates, currency and order, not search", () => {
  expect(activeFilterCount(q({}))).toBe(0);
  expect(activeFilterCount(q({ search: "x" }))).toBe(0);
  expect(activeFilterCount(q({ search: "x", status: "paid" }))).toBe(1);
  expect(activeFilterCount(q({ range: "custom" }))).toBe(0);
  expect(activeFilterCount(q({ range: "custom", from: "2026-01-01" }))).toBe(1);
  expect(activeFilterCount(q({ range: "30d", currency: "NGN", sort: "amount" }))).toBe(3);
  expect(activeFilterCount(q({ status: "overdue", range: "30d", currency: "NGN", sort: "amount" }))).toBe(4);
});
