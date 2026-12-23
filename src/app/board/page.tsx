"use client";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useState } from "react";
import { toast } from "@/lib/client/toast";
import { Avatar } from "@/components/Avatar";
import { AvatarField } from "@/components/AvatarField";
import { BoardPage } from "@/components/BoardPage";
import { Tile, TileArrow, TileGrid, TileHead, TileRow, TileSub, TileValue } from "@/components/Tiles";
import { Alert, Button, Card, Checkbox, CopyButton, Field, LinkButton, TextLink, Textarea, useCanShare, useOrigin } from "@/components/ui";
import { api, type MerchantInfo, type PublicInvoice } from "@/lib/client/api";
import { formatFiat } from "@/lib/currencies";
import { useSession } from "@/lib/client/session";
import { boardPath } from "@/lib/board";
import { formatMoney, type Fx } from "@/lib/money";
import { avatarUrl } from "@/lib/tags";

type Summary = { last30: { orders: number; usd: number }; liveProducts: number; fx: Fx | null; currency: string };

/** The board's numbers; null while loading, or if they couldn't be loaded. */
function useBoardSummary() {
  const [s, setS] = useState<Summary | null>(null);
  useEffect(() => {
    api<Summary>("/api/board")
      .then(setS)
      .catch(() => {});
  }, []);
  return s;
}

type Orders = { orders: (PublicInvoice & { usd: number | null })[]; fx: Fx | null; currency: string };

/** The latest paid orders, for the board's list tile; null while loading or if they couldn't be loaded. */
function useLatestOrders() {
  const [o, setO] = useState<Orders | null>(null);
  useEffect(() => {
    api<Orders>("/api/board/orders")
      .then(setO)
      .catch(() => {});
  }, []);
  return o;
}

export default function Board() {
  return (
    <BoardPage title="Board" description="Your public page, where anyone can pay you or buy what you sell. No account needed.">
      <BoardHome />
    </BoardPage>
  );
}

/**
 * The board as tiles: the link itself (what buyers see, with share, QR and preview), what it
 * brought in, products, gift cards and the latest orders. Its settings sit at the bottom.
 */
function BoardHome() {
  const { merchant } = useSession();
  const summary = useBoardSummary();
  const latest = useLatestOrders();
  if (!merchant) return null;
  if (!merchant.tag) {
    return (
      <Card tone="strong" className="flex items-center justify-between gap-4">
        <div>
          <p className="font-semibold">Claim your tag first</p>
          <p className="text-sm text-muted">Your board lives at your tag, like nimbill/pay/ada.</p>
        </div>
        <LinkButton href="/settings#tag" size="sm" className="shrink-0">
          Claim tag
        </LinkButton>
      </Card>
    );
  }
  const money = (usd: number) => (summary ? formatMoney(usd, summary.currency, summary.fx, { whole: true }) : "—");
  const paid = (latest?.orders ?? []).filter((o) => o.status === "paid").slice(0, 3);
  const live = summary?.liveProducts ?? null;

  return (
    <div className="wide space-y-3">
      <TileGrid>
        <LinkTile merchant={merchant as MerchantInfo & { tag: string }} />

        <Tile href="/board/orders" label="Orders in the last 30 days">
          <TileHead label="Via board · 30D" />
          <TileValue>{money(summary?.last30.usd ?? 0)}</TileValue>
          <TileSub>{summary ? `${summary.last30.orders} ${summary.last30.orders === 1 ? "order" : "orders"}` : "Loading…"}</TileSub>
        </Tile>

        <Tile href="/board/products" label="Your products">
          <TileHead label="Products" aside={<TileArrow />} />
          <TileValue>{live === null ? "—" : `${live} live`}</TileValue>
          <TileSub>What you sell on your board</TileSub>
        </Tile>

        <Tile href="/board/gift-cards" label="Gift cards">
          <TileHead label="Gift cards" aside={<TileArrow />} />
          <p className="mt-2 text-body-sm text-muted">Cards people spend with you, and money paid in advance.</p>
        </Tile>

        <Tile href="/board/orders" label="All orders">
          <TileHead label="Orders" aside={<TileArrow />} />
          <p className="mt-2 text-body-sm text-muted">Every payment through your board, with receipts.</p>
        </Tile>

        <Tile className="col-span-2 lg:col-span-4">
          <TileHead
            label="Latest orders"
            aside={
              <TextLink href="/board/orders" muted className="text-caption">
                All orders
              </TextLink>
            }
          />
          {!latest ? (
            <p className="mt-3 text-body-sm text-muted">Loading…</p>
          ) : paid.length === 0 ? (
            <p className="mt-3 text-body-sm text-muted">When someone pays on your board, it shows up here.</p>
          ) : (
            <ul className="mt-2">
              {paid.map((o) => (
                <TileRow
                  key={o.id}
                  href={`/i/${o.id}`}
                  title={o.clientName}
                  sub={`${(o.items[0]?.quantity ?? 1) > 1 ? `${o.items[0].quantity} × ` : ""}${o.items[0]?.description ?? "Payment"} · ${new Date(o.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`}
                  value={formatFiat(o.total, o.currency)}
                />
              ))}
            </ul>
          )}
        </Tile>
      </TileGrid>

      <section id="edit" className="scroll-mt-4 space-y-3 pt-3">
        <h2 className="text-title">Edit your board</h2>
        <AvatarField merchant={merchant} />
        <BoardSettings merchant={merchant} />
      </section>
    </div>
  );
}

/** The link itself, as the screen's lead tile: who buyers see, and share, QR and preview. */
function LinkTile({ merchant }: { merchant: MerchantInfo & { tag: string } }) {
  const origin = useOrigin();
  const canShare = useCanShare();
  const [qr, setQr] = useState(false);
  const url = `${origin}${boardPath(merchant.tag)}`;
  const takes = ["NIM", ...(merchant.evmAddress ? ["USDT"] : []), merchant.boardOpenAmounts ? "open amounts" : "products only"].join(" · ");

  return (
    <Tile tone="accent" className="col-span-2 flex flex-col lg:row-span-2">
      <div className="flex items-start gap-3">
        <Avatar
          src={merchant.avatarVersion ? avatarUrl(merchant.tag, merchant.avatarVersion) : null}
          name={merchant.name}
          className="w-14 text-3xl"
          onAccent
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-title-sm">{merchant.name}</p>
          {merchant.bio && <p className="mt-0.5 line-clamp-2 text-body-sm text-on-accent/70">{merchant.bio}</p>}
          <p className="mt-1 truncate font-mono text-label">{(url || boardPath(merchant.tag)).replace(/^https?:\/\//, "")}</p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-on-accent/40 px-2.5 py-0.5 font-mono text-eyebrow font-semibold">
          <span aria-hidden className="blink h-1.5 w-1.5 bg-on-accent" />
          LIVE
        </span>
      </div>
      {/* Plain text, no coin logos: the gold NIM logo would vanish on the dark theme's gold tile. */}
      <p className="mt-3 font-mono text-eyebrow text-on-accent/70 uppercase">Takes {takes}</p>
      <div className="mt-4 flex flex-wrap gap-2 lg:mt-auto lg:pt-4">
        {canShare ? (
          <Button
            variant="onAccent"
            size="sm"
            className="min-h-11 flex-1"
            onClick={() => navigator.share({ url, text: "Pay me on NimBill" }).catch(() => {})}
          >
            Share link
          </Button>
        ) : (
          <CopyButton text={url} label="Copy link" variant="onAccent" size="sm" className="min-h-11 flex-1" />
        )}
        <Button variant="onAccentOutline" size="sm" className="min-h-11" aria-pressed={qr} onClick={() => setQr(!qr)}>
          {qr ? "Hide QR" : "QR"}
        </Button>
        <LinkButton href={boardPath(merchant.tag)} variant="onAccentOutline" size="sm" className="min-h-11">
          Preview
        </LinkButton>
        <LinkButton href="#edit" variant="onAccentOutline" size="sm" className="min-h-11">
          Edit
        </LinkButton>
      </div>
      {qr && (
        // The QR code keeps its own white square, so it scans in either theme.
        <div className="mt-4 flex justify-center rounded-xl bg-white p-4">
          <QRCodeSVG value={url} size={180} level="M" />
        </div>
      )}
    </Tile>
  );
}

/** What visitors see on the board, and what they may do there. Saved to the profile. */
function BoardSettings({ merchant }: { merchant: MerchantInfo }) {
  const { setMerchant } = useSession();
  const [bio, setBio] = useState(merchant.bio ?? "");
  const [open, setOpen] = useState(merchant.boardOpenAmounts);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = bio.trim() !== (merchant.bio ?? "") || open !== merchant.boardOpenAmounts;

  return (
    <Card>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            const r = await api<{ merchant: MerchantInfo }>("/api/me", { body: { bio: bio.trim(), boardOpenAmounts: open } });
            setMerchant(r.merchant);
            toast.success("Board settings saved");
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Bio" htmlFor="bio" optional hint="One line under your name on the board, like what you do and where.">
          <Textarea
            id="bio"
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Brand designer, Lagos"
            maxLength={160}
            className="min-h-20"
          />
        </Field>
        <Checkbox
          label="Accept open payments"
          description="Visitors can type their own amount and what it's for. Turn it off to sell only your products."
          checked={open}
          onChange={(e) => setOpen(e.target.checked)}
        />
        {error && <Alert kind="error">{error}</Alert>}
        <Button type="submit" variant="secondary" block loading={busy} disabled={!changed}>
          Save board settings
        </Button>
      </form>
    </Card>
  );
}
