import type { Metadata } from "next";

// The code lives in the link's #fragment, which never reaches the server, so the page can't name the card.
export const metadata: Metadata = {
  title: "Gift card balance",
  description: "Check what's left on a NimBill gift card or prepaid balance, and where to spend it.",
  robots: { index: false, follow: false },
};

export default function Layout({ children }: LayoutProps<"/g">) {
  return children;
}
