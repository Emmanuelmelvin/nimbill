"use client";
import type { ReactNode } from "react";
import { useSession } from "@/lib/client/session";
import { Header, Loader, OpenInNimiqPay, PageTitle, TabBar } from "./ui";

/** A signed-in screen with the tab bar: header, title, content, tabs. `back` adds a back arrow. */
export function TabPage({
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
        <OpenInNimiqPay text="Sign in with Nimiq Pay to see this page." />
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
