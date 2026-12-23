"use client";
import type { ReactNode } from "react";
import { useSession } from "@/lib/client/session";
import { Header, Loader, OpenInNimiqPay, PageTitle, TabBar } from "./ui";

/**
 * A screen on the board side: header, title, content and the tab bar. The board's own pages
 * (products, gift cards, orders) open from tiles on the board and pass `back="/board"`.
 */
export function BoardPage({
  title,
  description,
  back,
  children,
}: {
  title: string;
  description?: ReactNode;
  back?: string;
  children: ReactNode;
}) {
  const { merchant, loading } = useSession();
  return (
    <>
      <Header back={back} />
      {loading ? (
        <Loader />
      ) : !merchant ? (
        <OpenInNimiqPay text="Sign in with Nimiq Pay to see your board." />
      ) : (
        <>
          <PageTitle title={title} description={description} />
          {children}
          <TabBar />
        </>
      )}
    </>
  );
}
