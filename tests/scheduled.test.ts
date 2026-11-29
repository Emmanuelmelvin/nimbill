// Checks scheduled invoices: one-off invoices sent on a later day (recurring schedules with interval
// "once"), changing the day of a schedule, the request rules and the emails. Runs against an
// in-memory PGlite, never .data or a real database, and sends no email.
// Run: bun test tests/scheduled.test.ts
import { test } from "bun:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import * as schema from "../src/lib/db/schema.ts";
import { memoryDb } from "./memory-db.ts";

memoryDb();

const { getDb } = await import("../src/lib/db/index.ts");
const rec = await import("../src/lib/recurring.ts");
const { NewInvoiceBody, RecurringPatchBody, latestSendOn } = await import("../src/lib/schemas.ts");
const { recurringClientEmail, recurringMerchantEmail } = await import("../src/lib/emails/index.ts");

const db = await getDb();
const t = schema.recurringInvoices;
const merchant = "NQ00 TEST 0000 0000 0000 0000 0000 0000 0001";
await db.insert(schema.merchants).values({ address: merchant, name: "Test studio" });

const today = rec.todayDate();
const inDays = (n: number) => rec.addDaysToDate(today, n);
const base = {
  merchantAddress: merchant,
  merchantName: "Test studio",
  clientName: "Acme",
  clientEmail: "billing@acme.example",
  items: [{ description: "Logo design", quantity: 1, unitPrice: 250 }],
  currency: "USD",
};
const invoicesFor = async (id: string) => db.select().from(schema.invoices).where(eq(schema.invoices.recurringId, id));
const get = async (id: string) => (await rec.getRecurringInvoice(id))!;
const makeDue = (id: string) => db.update(t).set({ nextRunDate: today }).where(eq(t.id, id));

test("scheduling for a later day creates nothing yet", async () => {
  const s = await rec.createScheduledInvoice({ ...base, sendOn: inDays(5), dueDate: inDays(12) });
  assert.equal(s.interval, "once");
  assert.equal(s.status, "active");
  assert.equal(s.nextRunDate, inDays(5));
  assert.equal(s.dueDate, inDays(12));
  assert.equal((await invoicesFor(s.id)).length, 0);
  await rec.advanceDueRecurring(merchant); // not due yet
  assert.equal((await invoicesFor(s.id)).length, 0);
});

test("scheduling refuses today and a due date before the send day", async () => {
  await assert.rejects(rec.createScheduledInvoice({ ...base, sendOn: today }), /later day/);
  await assert.rejects(rec.createScheduledInvoice({ ...base, sendOn: inDays(5), dueDate: inDays(4) }), /due date/);
});

test("on the day, overlapping worker runs send it exactly once, with the picked due date", async () => {
  const s = await rec.createScheduledInvoice({ ...base, sendOn: inDays(3), dueDate: inDays(10) });
  await makeDue(s.id);
  await Promise.all([rec.advanceDueRecurring(merchant), rec.advanceDueRecurring(merchant), rec.advanceDueRecurring()]);
  const invoices = await invoicesFor(s.id);
  assert.equal(invoices.length, 1);
  assert.equal(invoices[0].dueDate, inDays(10));
  assert.equal(invoices[0].clientEmail, base.clientEmail);
  const after = await get(s.id);
  assert.equal(after.status, "sent");
  assert.equal(after.lastInvoiceId, invoices[0].id);
  assert.equal(after.generatedCount, 1);
  // A sent one-off is an ordinary invoice now: off the schedules list, with no recurring banner.
  assert.ok(!(await rec.listRecurringInvoices(merchant)).some((r) => r.id === s.id));
  assert.ok((await rec.listOnceScheduleIds(merchant)).has(s.id));
  assert.equal(rec.invoiceRecurringSummary(after), null);
  await rec.advanceDueRecurring(merchant);
  assert.equal((await invoicesFor(s.id)).length, 1);
});

test("send now sends it early, keeps the due date, and only once", async () => {
  const s = await rec.createScheduledInvoice({ ...base, sendOn: inDays(20), dueDate: inDays(30) });
  const { recurring: after, invoice } = await rec.updateRecurringSchedule(s.id, merchant, "issue_now");
  assert.ok(invoice);
  assert.equal(invoice.dueDate, inDays(30));
  assert.equal(after.status, "sent");
  await assert.rejects(rec.updateRecurringSchedule(s.id, merchant, "issue_now"), /already sent/);
  await assert.rejects(rec.updateRecurringSchedule(s.id, merchant, "cancel"), /already sent/);
  await makeDue(s.id);
  await rec.advanceDueRecurring(merchant);
  assert.equal((await invoicesFor(s.id)).length, 1);
});

test("send now racing the worker on the day sends it once", async () => {
  const s = await rec.createScheduledInvoice({ ...base, sendOn: inDays(2) });
  await makeDue(s.id);
  const results = await Promise.allSettled([rec.updateRecurringSchedule(s.id, merchant, "issue_now"), rec.advanceDueRecurring(merchant)]);
  if (results[0].status === "rejected") assert.match((results[0].reason as Error).message, /just changed|already sent/);
  assert.equal((await invoicesFor(s.id)).length, 1);
});

test("changing the day moves it, within its due date", async () => {
  const s = await rec.createScheduledInvoice({ ...base, sendOn: inDays(5), dueDate: inDays(10) });
  const { recurring: moved } = await rec.updateRecurringSchedule(s.id, merchant, "reschedule", inDays(8));
  assert.equal(moved.nextRunDate, inDays(8));
  await assert.rejects(rec.updateRecurringSchedule(s.id, merchant, "reschedule", inDays(11)), /due date/);
  await assert.rejects(rec.updateRecurringSchedule(s.id, merchant, "reschedule", today), /later day/);
});

test("a scheduled invoice can't be paused, and cancelling it sends nothing", async () => {
  const s = await rec.createScheduledInvoice({ ...base, sendOn: inDays(4) });
  await assert.rejects(rec.updateRecurringSchedule(s.id, merchant, "pause"), /can't be paused/);
  await rec.updateRecurringSchedule(s.id, merchant, "cancel");
  await makeDue(s.id);
  await rec.advanceDueRecurring(merchant);
  assert.equal((await invoicesFor(s.id)).length, 0);
  assert.ok(!(await rec.listRecurringInvoices(merchant)).some((r) => r.id === s.id));
  await assert.rejects(rec.updateRecurringSchedule(s.id, merchant, "issue_now"), /cancelled/);
});

test("another merchant can't touch a scheduled invoice", async () => {
  const s = await rec.createScheduledInvoice({ ...base, sendOn: inDays(4) });
  await assert.rejects(rec.updateRecurringSchedule(s.id, "NQ00 SOMEONE ELSE", "issue_now"), /not found/i);
});

test("a recurring schedule can start later and move its next day (and day of the month)", async () => {
  const { recurring, invoice } = await rec.createRecurringInvoice({ ...base, interval: "monthly", dueDays: 7, startDate: inDays(6) });
  assert.equal(invoice, null);
  assert.equal(recurring.nextRunDate, inDays(6));
  const target = inDays(9);
  const { recurring: moved } = await rec.updateRecurringSchedule(recurring.id, merchant, "reschedule", target);
  assert.equal(moved.nextRunDate, target);
  assert.equal(moved.anchorDay, rec.dayOfMonth(target));
  assert.ok(rec.invoiceRecurringSummary(moved));
});

test("request rules: a later day needs the client's email, a due date on or after it, and at most a year", () => {
  const body = { clientName: "Acme", currency: "USD", items: [{ description: "Logo", quantity: 1, unitPrice: 10 }] };
  assert.ok(NewInvoiceBody.safeParse({ ...body, sendOn: inDays(3), clientEmail: "a@b.example" }).success);
  assert.ok(NewInvoiceBody.safeParse({ ...body, sendOn: today }).success); // today = now, no email needed
  const noEmail = NewInvoiceBody.safeParse({ ...body, sendOn: inDays(3) });
  assert.ok(!noEmail.success && noEmail.error.issues.some((i) => i.path.join(".") === "clientEmail"));
  const earlyDue = NewInvoiceBody.safeParse({ ...body, sendOn: inDays(3), clientEmail: "a@b.example", dueDate: inDays(2) });
  assert.ok(!earlyDue.success && earlyDue.error.issues.some((i) => i.path.join(".") === "dueDate"));
  assert.ok(!NewInvoiceBody.safeParse({ ...body, sendOn: inDays(-1), clientEmail: "a@b.example" }).success);
  assert.ok(!NewInvoiceBody.safeParse({ ...body, sendOn: rec.addDaysToDate(latestSendOn(), 1), clientEmail: "a@b.example" }).success);
  assert.ok(RecurringPatchBody.safeParse({ action: "reschedule", sendOn: inDays(2) }).success);
  assert.ok(!RecurringPatchBody.safeParse({ action: "reschedule" }).success);
  assert.ok(RecurringPatchBody.safeParse({ action: "issue_now" }).success);
});

test("emails for a scheduled one-off have no schedule and nothing to unsubscribe from", async () => {
  const s = await rec.createScheduledInvoice({ ...base, sendOn: inDays(2) });
  const { invoice } = await rec.updateRecurringSchedule(s.id, merchant, "issue_now");
  assert.ok(invoice);
  const client = await recurringClientEmail(invoice, s);
  assert.doesNotMatch(client.text, /unsubscribe|^Schedule /im);
  assert.equal(client.headers, undefined, "no List-Unsubscribe header");
  assert.doesNotMatch(client.html, /unsubscribe/i);
  assert.match(client.text, /here is invoice INV-/);
  const owner = await recurringMerchantEmail(invoice, s);
  assert.match(owner.subject, /sent to Acme/);
  assert.doesNotMatch(owner.text, /^(Next invoice|Schedule) /m);
  // A recurring email still offers the unsubscribe link.
  assert.match((await recurringClientEmail(invoice, { id: s.id, interval: "monthly" })).text, /Unsubscribe/);
});
