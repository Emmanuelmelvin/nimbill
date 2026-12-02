"use client";
import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";
import { formatFiat } from "@/lib/currencies";
import { AnchorButton, Button, CodeBlock, CopyButton, useCanShare, useOrigin } from "./ui";

/**
 * Pass a card on: its code to read out or paste, and a link (with the code in it) to send over
 * WhatsApp, the share sheet or a QR code. Whoever has either can spend the balance.
 */
export function GiftCardShare({
  code,
  path,
  kind,
  merchantName,
  balance,
  currency,
}: {
  code: string;
  path: string;
  kind: "gift_card" | "prepaid";
  merchantName: string;
  balance: string;
  currency: string;
}) {
  const origin = useOrigin();
  const canShare = useCanShare();
  const [showQr, setShowQr] = useState(false);
  const url = origin ? `${origin}${path}` : "";
  const what = kind === "prepaid" ? "prepaid balance" : "gift card";
  const text = `A ${formatFiat(balance, currency)} ${what} for ${merchantName}. Your code: ${code}. Check it or spend it here:`;

  return (
    <div className="space-y-3">
      <div>
        <p className="font-mono text-[10px] tracking-wider text-muted uppercase">Code</p>
        <CodeBlock className="mt-1 text-center text-lg font-bold tracking-wider break-normal">{code}</CodeBlock>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {canShare ? (
          <Button onClick={() => navigator.share({ title: `${merchantName} ${what}`, text, url }).catch(() => {})}>Share</Button>
        ) : (
          <AnchorButton href={`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`} target="_blank" rel="noreferrer">
            WhatsApp
          </AnchorButton>
        )}
        <CopyButton text={code} label="Copy code" />
      </div>
      <CopyButton text={url} label="Copy link" variant="secondary" block />
      <Button variant="secondary" block onClick={() => setShowQr((s) => !s)}>
        {showQr ? "Hide QR code" : "Show QR code"}
      </Button>
      {showQr && url && (
        <div className="flex flex-col items-center gap-2 border border-line py-4">
          <QRCodeSVG value={url} size={200} level="M" />
          <p className="text-xs text-muted">Scan to check the balance and spend it</p>
        </div>
      )}
      <p className="text-xs text-muted">
        Anyone with this code or link can spend the balance, so share it only with the person it&apos;s for. It never expires.
      </p>
    </div>
  );
}
