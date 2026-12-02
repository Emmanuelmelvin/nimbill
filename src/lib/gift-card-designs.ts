// How a gift card looks: its colours, the ribbon and the bow. Shared by the server (which saves the
// merchant's pick) and the browser (which draws it). The palette leans on Nimiq's brand colours, so
// a NimBill gift card sits well next to the Nimiq Pay wallet. Prepaid balances aren't gifts and keep
// their own plain, ruled look (see GiftCardArt).

export type GiftCardDesign = {
  id: string;
  name: string;
  /** The card's face. */
  background: string;
  /** A finer pattern on top of the face. */
  pattern: string;
  text: string;
  /** Labels and smaller text. */
  soft: string;
  ribbon: string;
  /** The bow's outline. */
  bowStroke: string;
  /** The two cards fanned out behind it. */
  back: [string, string];
};

const dots = (rgba: string) => `radial-gradient(${rgba} 1px, transparent 1px)`;

export const GIFT_CARD_DESIGNS = [
  {
    id: "gold",
    name: "Gold",
    background: "linear-gradient(135deg, #fbe38e 0%, #f0c330 38%, #e9b213 62%, #c8920a 100%)",
    pattern: dots("rgb(31 35 72 / 0.10)"),
    text: "#1f2348",
    soft: "rgb(31 35 72 / 0.68)",
    ribbon: "#1f2348",
    bowStroke: "#0d0f24",
    back: ["#1f2348", "#f6d564"],
  },
  {
    id: "midnight",
    name: "Midnight",
    background: "linear-gradient(135deg, #323a85 0%, #1f2348 55%, #10122b 100%)",
    pattern: dots("rgb(255 255 255 / 0.08)"),
    text: "#ffffff",
    soft: "rgb(255 255 255 / 0.70)",
    ribbon: "#e9b213",
    bowStroke: "#8a6400",
    back: ["#e9b213", "#3b4596"],
  },
  {
    id: "ocean",
    name: "Ocean",
    background: "linear-gradient(135deg, #36d6bd 0%, #21bca5 30%, #0582ca 100%)",
    pattern: dots("rgb(255 255 255 / 0.12)"),
    text: "#ffffff",
    soft: "rgb(255 255 255 / 0.78)",
    ribbon: "#ffffff",
    bowStroke: "#04507d",
    back: ["#1f2348", "#7fe3d3"],
  },
  {
    id: "sunset",
    name: "Sunset",
    background: "linear-gradient(135deg, #ffb347 0%, #fc8702 40%, #d94432 100%)",
    pattern: dots("rgb(255 255 255 / 0.12)"),
    text: "#ffffff",
    soft: "rgb(255 255 255 / 0.80)",
    ribbon: "#fff1d6",
    bowStroke: "#9c2c1f",
    back: ["#5f1e16", "#ffc977"],
  },
  {
    id: "berry",
    name: "Berry",
    background: "linear-gradient(135deg, #b07cf0 0%, #7a4fc4 45%, #3b2a63 100%)",
    pattern: dots("rgb(255 255 255 / 0.10)"),
    text: "#ffffff",
    soft: "rgb(255 255 255 / 0.75)",
    ribbon: "#f9c6e4",
    bowStroke: "#8a2d63",
    back: ["#f9c6e4", "#4b3680"],
  },
  {
    id: "classic",
    name: "Classic",
    background: "linear-gradient(135deg, #2b2b2b 0%, #000000 70%)",
    pattern: dots("rgb(255 255 255 / 0.09)"),
    text: "#ffffff",
    soft: "rgb(255 255 255 / 0.70)",
    ribbon: "#ffffff",
    bowStroke: "#000000",
    back: ["#f5f5f5", "#262626"],
  },
] as const satisfies readonly GiftCardDesign[];

export type GiftCardDesignId = (typeof GIFT_CARD_DESIGNS)[number]["id"];
export const GIFT_CARD_DESIGN_IDS = GIFT_CARD_DESIGNS.map((d) => d.id) as unknown as [GiftCardDesignId, ...GiftCardDesignId[]];
export const DEFAULT_GIFT_CARD_DESIGN: GiftCardDesignId = "gold";

/** The design with this id, or the default for an unknown or missing one. */
export function giftCardDesign(id: string | null | undefined): GiftCardDesign {
  return GIFT_CARD_DESIGNS.find((d) => d.id === id) ?? GIFT_CARD_DESIGNS[0];
}
