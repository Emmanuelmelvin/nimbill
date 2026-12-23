"use client";
import { useMemo } from "react";
import { Alert, Card, CoinText, Eyebrow, Header, LinkButton, Loader, PageTitle, TabBar, TextLink } from "@/components/ui";
import { EarningsCard } from "@/components/EarningsCard";
import { currentGoal } from "@/components/Goals";
import { timeAgo } from "@/components/InvoiceReminder";
import { MiniBars, PayLinkTile, Ring, Tile, TileArrow, TileGrid, TileHead, TileRow, TileSub, TileValue } from "@/components/Tiles";
import { Landing } from "@/components/landing/Landing";
import { ProfileForm } from "@/components/ProfileForm";
import { useLedger } from "@/lib/client/ledger";
import { useSession } from "@/lib/client/session";
import { buildSeries, changePercent, goalProgress, localDate } from "@/lib/earnings";
import { formatMoney } from "@/lib/money";
import type { EndpointHealth } from "@/lib/webhooks";

export default function Home() {
  const { merchant, loading } = useSession();
  // Signed out: the landing page brings its own full-width header.
  if (!loading && !merchant) return <Landing />;
  return (
    <>
      <Header />
      {loading || !merchant ? (
        <Loader />
      ) : !merchant.name ? (
        <div>
          <PageTitle title="Welcome! One quick step" description="This is how your name appears on invoices and receipts." />
          <Card>
            <ProfileForm submitLabel="Continue" />
          </Card>
        </div>
      ) : (
        <>
          <Dashboard />
          <TabBar />
        </>
      )}
    </>
  );
}

const dateTime = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "");

/** The store's webhook URL is about to be removed for failing, or was. Shown until it is fixed in Settings. */
function WebhookAlert({ health }: { health: EndpointHealth }) {
  const removed = health.state === "removed";
  return (
    <Card tone="strong" className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <p className="font-semibold">{removed ? "Webhooks were removed" : "Your webhook URL is failing"}</p>
        <p className="text-sm text-muted">
          {removed
            ? `Your store's URL kept failing, so webhooks were turned off on ${dateTime(health.removedAt)}.`
            : `Every delivery since ${dateTime(health.failingSince)} has failed. Fix it by ${dateTime(health.removeAt)} or webhooks will be removed.`}
        </p>
      </div>
      <LinkButton href="/settings#webhooks" size="sm" className="shrink-0">
        {removed ? "Turn on" : "Fix"}
      </LinkButton>
    </Card>
  );
}

/** "Tue, 23 Dec", in the reader's own format. */
const todayLabel = () => new Date().toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });

/** "Hi, Ada" and today's date above the tiles. */
function Greeting({ name }: { name: string }) {
  const first = name.trim().split(/\s+/)[0] || name;
  const today = todayLabel();
  return (
    <div className="mb-4">
      <Eyebrow>{today}</Eyebrow>
      <h1 className="mt-1 text-headline">Hi, {first}</h1>
    </div>
  );
}

/**
 * Signed-in home, as tiles: what came in this month, who still owes you (and who is late), how the
 * goal is going, your pay link, and the latest payments. The full earnings chart sits underneath.
 */
function Dashboard() {
  const { ledger, error } = useLedger();
  const { merchant } = useSession();

  const owed = useMemo(() => {
    const today = localDate();
    const open = ledger?.open ?? [];
    const overdue = open.filter((i) => i.dueDate && i.dueDate < today);
    const sum = (list: typeof open) => list.reduce((s, i) => s + (i.usd ?? 0), 0);
    // Who is late, each name once, oldest due date first.
    const late = [
      ...new Set([...overdue].sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? "")).map((i) => i.clientName.trim())),
    ];
    return { count: open.length, usd: sum(open), overdueCount: overdue.length, overdueUsd: sum(overdue), late };
  }, [ledger]);

  const month = useMemo(() => (ledger ? buildSeries(ledger.points, "30d") : null), [ledger]);

  if (error && !ledger) return <Alert kind="error">{error}</Alert>;
  if (!ledger || !month) return <Loader />;

  const goal = currentGoal(ledger.goals);
  const progress = goal ? goalProgress(goal, ledger.points, ledger.fx) : null;
  const plural = (n: number) => `${n} ${n === 1 ? "invoice" : "invoices"}`;
  const money = (usd: number) => formatMoney(usd, ledger.currency, ledger.fx, { whole: true });
  const change = changePercent(month);
  const payments = `${month.count} ${month.count === 1 ? "payment" : "payments"}`;
  const recent = ledger.points.toReversed().slice(0, 4);
  const lateNames = owed.late.length > 2 ? `${owed.late.slice(0, 2).join(", ")} and ${owed.late.length - 2} more` : owed.late.join(" and ");

  return (
    <div className="wide space-y-3">
      {merchant?.name && <Greeting name={merchant.name} />}

      {ledger.webhooks && <WebhookAlert health={ledger.webhooks} />}

      {/* Accounts made before tags existed: ask once, until a tag is claimed. */}
      {merchant && !merchant.tag && (
        <Card tone="strong" className="flex items-center justify-between gap-4">
          <div>
            <p className="font-semibold">Claim your NimBill tag</p>
            <p className="text-sm text-muted">Get paid with a short name like ada@nimbill instead of a wallet address.</p>
          </div>
          <LinkButton href="/settings#tag" size="sm" className="shrink-0">
            Claim tag
          </LinkButton>
        </Card>
      )}

      <TileGrid>
        <Tile tone="accent" href="#earnings" label="See your earnings in detail" className="col-span-2 flex flex-col lg:row-span-2">
          <TileHead label="Earned · last 30 days" aside={<TileArrow onAccent />} onAccent />
          <p className="mt-2 text-display-md break-words tabular-nums">
            <CoinText>{money(month.usd)}</CoinText>
          </p>
          <TileSub onAccent>
            {change !== null && (
              <span className="font-semibold text-on-accent">
                {change >= 0 ? "▲" : "▼"} {Math.abs(change) >= 1000 ? "999+" : Math.abs(change).toFixed(0)}%{" "}
              </span>
            )}
            {change !== null ? `vs the 30 days before · ${payments}` : payments}
          </TileSub>
          <MiniBars buckets={month.buckets} className="mt-5 lg:mt-auto lg:h-40" />
          {month.count === 0 && (
            <p className="mt-2 text-caption text-on-accent/70">
              {ledger.points.length === 0 ? "Your earnings show up here once an invoice is paid." : "No payments in the last 30 days."}
            </p>
          )}
        </Tile>

        <Tile href="/invoices" label={`Still owed: ${money(owed.usd)}, ${plural(owed.count)}`}>
          <TileHead label="Still owed" />
          <TileValue>{money(owed.usd)}</TileValue>
          <TileSub>{plural(owed.count)}</TileSub>
        </Tile>

        {owed.overdueCount > 0 ? (
          <Tile tone="warning">
            <TileHead label="Overdue" />
            <TileValue>{money(owed.overdueUsd)}</TileValue>
            <TileSub>{lateNames || plural(owed.overdueCount)}</TileSub>
            <LinkButton href="/invoices?view=overdue" size="sm" className="mt-3 min-h-9">
              Remind
            </LinkButton>
          </Tile>
        ) : (
          <Tile>
            <TileHead label="Overdue" />
            <TileValue>{money(0)}</TileValue>
            <TileSub>Nobody is late</TileSub>
          </Tile>
        )}

        {goal && progress ? (
          <Tile href="/save" label={`Goal: ${goal.title}, ${Math.round(progress.fraction * 100)}%`} className="flex items-center gap-3">
            <Ring fraction={progress.fraction} label={`${Math.round(progress.fraction * 100)}% of your goal`} />
            <div className="min-w-0">
              <p className="text-title tabular-nums">{Math.round(progress.fraction * 100)}%</p>
              <p className="truncate text-caption text-muted">{goal.title}</p>
            </div>
          </Tile>
        ) : (
          <Tile>
            <TileHead label="Goal" />
            <p className="mt-2 text-body-sm text-muted">Pick a target and a deadline.</p>
            <LinkButton href="/save" variant="secondary" size="sm" className="mt-3 min-h-9">
              Set goal
            </LinkButton>
          </Tile>
        )}

        {merchant?.tag && <PayLinkTile tag={merchant.tag} />}

        <Tile className="col-span-2 lg:col-span-4">
          <TileHead
            label="Latest payments"
            aside={
              <TextLink href="/invoices" muted className="text-caption">
                All invoices
              </TextLink>
            }
          />
          {recent.length === 0 ? (
            <p className="mt-3 text-body-sm text-muted">Payments show up here as soon as a client pays.</p>
          ) : (
            <ul className="mt-2">
              {recent.map((p) => (
                <TileRow key={p.at + p.client} title={p.client} sub={`Paid in ${p.asset} · ${timeAgo(p.at)}`} value={`+${money(p.usd)}`} />
              ))}
            </ul>
          )}
        </Tile>
      </TileGrid>

      {/* The full chart: periods, NIM / USDT / your currency, where the money came from. */}
      <div id="earnings" className="scroll-mt-4 pt-3">
        {/* Remount when the currency changes so the unit toggle starts on it. */}
        <EarningsCard key={ledger.currency} points={ledger.points} fx={ledger.fx} currency={ledger.currency} goal={goal} />
      </div>
    </div>
  );
}
