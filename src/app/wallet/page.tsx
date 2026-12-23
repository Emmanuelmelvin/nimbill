"use client";
import { useEffect, useState } from "react";
import { currentGoal } from "@/components/Goals";
import { TabPage } from "@/components/TabPage";
import { Ring, Tile, TileArrow, TileGrid, TileHead, TileRow, TileSub } from "@/components/Tiles";
import { LinkButton, TextLink } from "@/components/ui";
import { api } from "@/lib/client/api";
import { getSavedChequeSecret } from "@/lib/client/cheque-secrets";
import { useLedger } from "@/lib/client/ledger";
import { amountText, chequeTitle, statusLabel } from "@/lib/cheque-labels";
import type { PublicCheque } from "@/lib/cheques";
import { LUNA_PER_NIM } from "@/lib/currencies";
import { goalProgress } from "@/lib/earnings";
import { formatMoney, formatUnit, toUsd } from "@/lib/money";

export default function Wallet() {
  return (
    <TabPage title="Wallet" description="Payments land in your own Nimiq wallet. Move money, write cheques and track your goal from here.">
      <WalletHome />
    </TabPage>
  );
}

/** The NIM balance, read by the server from the Nimiq network; undefined while loading, null if it failed. */
function useNimBalance() {
  const [nim, setNim] = useState<number | null | undefined>(undefined);
  useEffect(() => {
    api<{ nim: number }>("/api/withdraw/balance")
      .then((r) => setNim(r.nim / LUNA_PER_NIM))
      .catch(() => setNim(null));
  }, []);
  return nim;
}

/** Your latest cheques, written and received; null while loading or if they couldn't be loaded. */
function useCheques() {
  const [cheques, setCheques] = useState<PublicCheque[] | null>(null);
  useEffect(() => {
    api<{ cheques: PublicCheque[] }>("/api/cheques")
      .then((r) => setCheques(r.cheques))
      .catch(() => setCheques([]));
  }, []);
  return cheques;
}

/**
 * Everything about your own money, as tiles: the balance with Withdraw and Send, your goal, staking,
 * writing and cashing cheques, and your latest cheques. Each opens its full page.
 */
function WalletHome() {
  const nim = useNimBalance();
  const cheques = useCheques();
  const { ledger } = useLedger();
  const goal = ledger ? currentGoal(ledger.goals) : null;
  const progress = goal && ledger ? goalProgress(goal, ledger.points, ledger.fx) : null;
  const usd = nim ? toUsd(nim, "NIM", ledger?.fx ?? null) : null;

  return (
    <div className="wide">
      <TileGrid>
        <Tile tone="accent" className="col-span-2 flex flex-col lg:row-span-2">
          <TileHead label="NIM balance" onAccent />
          <p className="mt-2 text-display-md break-words tabular-nums">
            {/* No coin logo here: gold on the dark theme's gold tile. The label says it's NIM. */}
            {nim === undefined ? "…" : nim === null ? "—" : formatUnit(nim, "NIM", { whole: true })}
          </p>
          <TileSub onAccent>
            {nim === null
              ? "Your balance couldn't be loaded just now. Nimiq Pay shows it too."
              : usd !== null && ledger && ledger.currency !== "USD"
                ? `About ${formatMoney(usd, ledger.currency, ledger.fx, { whole: true })}`
                : usd !== null
                  ? `About ${formatMoney(usd, "USD", ledger?.fx ?? null, { whole: true })}`
                  : "USDT you've been paid shows on the Withdraw page."}
          </TileSub>
          <div className="mt-5 flex gap-2 lg:mt-auto">
            <LinkButton href="/withdraw" variant="onAccent" size="sm" className="min-h-11 flex-1">
              Withdraw
            </LinkButton>
            <LinkButton href="/send" variant="onAccentOutline" size="sm" className="min-h-11 flex-1">
              Send
            </LinkButton>
          </div>
        </Tile>

        {goal && progress ? (
          <Tile href="/save" label={`Goal: ${goal.title}, ${Math.round(progress.fraction * 100)}%`} className="flex items-center gap-3">
            <Ring fraction={progress.fraction} label={`${Math.round(progress.fraction * 100)}% of your goal`} />
            <div className="min-w-0">
              <p className="text-title tabular-nums">{Math.round(progress.fraction * 100)}%</p>
              <p className="truncate text-caption text-muted">{goal.title}</p>
            </div>
          </Tile>
        ) : (
          <Tile href="/save" label="Set an earnings goal">
            <TileHead label="Goal" aside={<TileArrow />} />
            <p className="mt-2 text-title-sm">Set a goal</p>
            <TileSub>A target and a deadline</TileSub>
          </Tile>
        )}

        <Tile href="/save#stake" label="Staking">
          <TileHead label="Staking" aside={<TileArrow />} />
          <p className="mt-2 text-title-sm">Put your NIM to work</p>
          <TileSub>Earn on what you hold</TileSub>
        </Tile>

        <Tile href="/cheques" label="Write a cheque">
          <TileHead label="Write a cheque" aside={<TileArrow />} />
          <p className="mt-2 text-body-sm text-muted">Send NIM as a link or QR code. It never bounces.</p>
        </Tile>

        <Tile href="/cheques#cash" label="Cash a cheque">
          <TileHead label="Cash a cheque" aside={<TileArrow />} />
          <p className="mt-2 text-body-sm text-muted">Paste a cheque code or open its link.</p>
        </Tile>

        <Tile className="col-span-2 lg:col-span-4">
          <TileHead
            label="Your cheques"
            aside={
              <TextLink href="/cheques#mine" muted className="text-caption">
                All cheques
              </TextLink>
            }
          />
          {!cheques ? (
            <p className="mt-3 text-body-sm text-muted">Loading…</p>
          ) : cheques.length === 0 ? (
            <p className="mt-3 text-body-sm text-muted">Cheques you write, cash or get sent to your tag show up here.</p>
          ) : (
            <ul className="mt-2">
              {cheques.slice(0, 3).map((c) => (
                <TileRow
                  key={c.id}
                  // Like the cheques page: the link key only lives in this browser, and lets the writer manage it.
                  href={`/c/${c.id}${getSavedChequeSecret(c.id) ? `#${getSavedChequeSecret(c.id)}` : ""}`}
                  title={chequeTitle(c)}
                  sub={`${c.number} · ${statusLabel(c)}`}
                  value={`${c.direction === "received" ? "+" : ""}${amountText(c)}`}
                />
              ))}
            </ul>
          )}
        </Tile>
      </TileGrid>
    </div>
  );
}
