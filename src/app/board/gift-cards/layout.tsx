import type { Metadata } from "next";

export const metadata: Metadata = { title: "Gift cards" };

export default function Layout({ children }: LayoutProps<"/board/gift-cards">) {
  return children;
}
