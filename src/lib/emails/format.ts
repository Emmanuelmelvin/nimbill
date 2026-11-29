import type { RecurringInterval } from "../db/schema";
import { siteUrl } from "../site";

// Small text helpers shared by the emails.

/** Client and merchant names are user-supplied; keep them on one line in subjects and headings. */
export const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

/** End a sentence with one full stop, even when it ends in a name like "Mercichidi and Co." */
export const endSentence = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`);

export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Nov 29, 2026, 2:05 PM UTC" */
export const formatUtc = (d: Date) =>
  `${new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(d)} UTC`;

/** An absolute link into the app, e.g. appUrl("/i/abc") -> "https://nimbill.app/i/abc". */
export const appUrl = (path: string) => new URL(path, siteUrl()).toString();

export const INTERVAL_NOUN: Record<RecurringInterval, string> = {
  once: "scheduled",
  weekly: "weekly",
  biweekly: "bi-weekly",
  monthly: "monthly",
  quarterly: "quarterly",
  yearly: "yearly",
};

/** Why a merchant gets the emails sent to the address saved in Settings. */
export const MERCHANT_WHY = "You get this email because your address is saved in NimBill Settings. Remove it there to stop these emails.";
