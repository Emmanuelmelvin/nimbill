import { ImageResponse } from "next/og";
import { INK, MUTED, OG_SIZE, OgFrame } from "@/lib/og";

// The page sets its own openGraph, which drops the inherited share image, so it has its own: the board's three
// kinds of post, in the board's colours.
export const alt = "NimBill feedback: report a bug, share an idea, write a review. Vote in Nimiq Pay.";
export const size = OG_SIZE;
export const contentType = "image/png";

const KINDS = [
  { color: "#e5484d", label: "Report a bug" },
  { color: "#8b5cf6", label: "Share an idea" },
  { color: "#e9a00b", label: "Write a review" },
];

export default function Image() {
  return new ImageResponse(
    <OgFrame footerLeft="feedback.nimbill.mblob.me" footerRight="Vote in Nimiq Pay">
      <div style={{ display: "flex", flexDirection: "column", gap: 34 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ display: "flex", fontSize: 26, letterSpacing: 3, textTransform: "uppercase", color: MUTED }}>Feedback</div>
          <div style={{ display: "flex", fontSize: 84, lineHeight: 1.05, letterSpacing: -3 }}>Help shape NimBill</div>
        </div>
        <div style={{ display: "flex", gap: 20 }}>
          {KINDS.map((k) => (
            <div
              key={k.label}
              style={{ display: "flex", alignItems: "center", gap: 14, border: `2px solid ${INK}`, padding: "14px 22px", fontSize: 30 }}
            >
              <div style={{ display: "flex", width: 18, height: 18, background: k.color }} />
              {k.label}
            </div>
          ))}
        </div>
      </div>
    </OgFrame>,
    OG_SIZE,
  );
}
