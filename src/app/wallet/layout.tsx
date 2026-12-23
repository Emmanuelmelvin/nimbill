import type { Metadata } from "next";

export const metadata: Metadata = { title: "Wallet" };

export default function Layout({ children }: LayoutProps<"/wallet">) {
  return children;
}
