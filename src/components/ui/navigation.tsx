"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useSession } from "@/lib/client/session";
import { LinkButton } from "./button";
import { withCoins } from "./coins";
import { cx } from "./cx";

/** The NimBill mark: a receipt with a torn (zigzag) edge and an "N". Same shape as app/icon.svg. */
export function LogoMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className={className}>
      <path d="M5 2H27V26L24.25 30L21.5 26L18.75 30L16 26L13.25 30L10.5 26L7.75 30L5 26Z" fill="currentColor" />
      <path d="M11 20V9L21 20V9" fill="none" className="stroke-paper" strokeWidth="3" strokeLinecap="square" strokeLinejoin="miter" />
    </svg>
  );
}

export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2 text-ink" aria-label="NimBill home">
      <LogoMark />
      <span className="text-lg font-semibold tracking-tighter">NimBill</span>
    </Link>
  );
}

const MODES = [
  { href: "/", label: "Account" },
  { href: "/board", label: "Board" },
] as const;

export function Header({ back }: { back?: string }) {
  const { merchant } = useSession();
  const path = usePathname();
  const board = path.startsWith("/board");
  return (
    <header className="no-print mb-6 flex h-16 items-center justify-between gap-2 border-b border-line">
      <div className="flex items-center gap-1">
        {back && (
          <LinkButton href={back} variant="ghost" size="icon" className="-ml-3" aria-label="Back">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square">
              <path d="M15 18l-6-6 6-6" />
            </svg>
          </LinkButton>
        )}
        <Logo />
      </div>
      {merchant && (
        <div className="flex items-center gap-2">
          {!back && (
            <nav aria-label="Mode" className="grid grid-cols-2 gap-0.5 rounded-full bg-subtle p-1">
              {MODES.map((m) => {
                const on = (m.href === "/board") === board;
                return (
                  <Link
                    key={m.href}
                    href={m.href}
                    aria-current={on ? "page" : undefined}
                    className={cx(
                      "flex h-8 items-center justify-center rounded-full px-3 font-mono text-eyebrow uppercase transition-[background-color,color] duration-150",
                      on ? "bg-ink text-paper" : "text-ink hover:bg-paper",
                    )}
                  >
                    {m.label}
                  </Link>
                );
              })}
            </nav>
          )}
          <LinkButton
            href="/settings"
            variant="secondary"
            size={back ? "sm" : "icon"}
            className={back ? undefined : "h-9 w-9"}
            aria-label="Settings"
          >
            {back && <span className="max-w-[9rem] truncate">{merchant.name || "Settings"}</span>}
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
            </svg>
          </LinkButton>
        </div>
      )}
    </header>
  );
}

/** Page heading with an optional line of description. */
export function PageTitle({ title, description, className }: { title: ReactNode; description?: ReactNode; className?: string }) {
  return (
    <div className={cx("mb-5", className)}>
      <h1 className="text-headline">{withCoins(title)}</h1>
      {description && <p className="mt-2 text-sm text-muted">{withCoins(description)}</p>}
    </div>
  );
}

const LINK = "underline decoration-1 underline-offset-4 hover:decoration-2";

/** An underlined text link. `external` opens in a new tab. */
export function TextLink({
  href,
  external,
  muted,
  className,
  children,
}: {
  href: string;
  external?: boolean;
  muted?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const cls = cx(LINK, muted ? "text-muted hover:text-ink" : "text-ink", className);
  return external ? (
    <a href={href} target="_blank" rel="noreferrer" className={cls}>
      {withCoins(children)}
    </a>
  ) : (
    <Link href={href} className={cls}>
      {withCoins(children)}
    </Link>
  );
}

/** A collapsible section (native <details>). */
export function Disclosure({ summary, children, className }: { summary: ReactNode; children: ReactNode; className?: string }) {
  return (
    <details className={cx("group border-t border-line", className)}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-sm font-medium">
        {withCoins(summary)}
        <span aria-hidden className="font-mono text-base transition-transform duration-200 ease-out group-open:rotate-45">
          +
        </span>
      </summary>
      <div className="space-y-2 pb-1">{children}</div>
    </details>
  );
}

/** Kept as a no-op export: the Account | Board mode switcher now lives directly inside `Header`. */
export function ModeSwitch() {
  return null;
}

export const TAB_ICON = {
  width: 22,
  height: 22,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "square",
} as const;

type Tab = { href: string; label: string; icon: ReactNode };

/** The invoicing side's tabs. */
export const TABS: Tab[] = [
  { href: "/", label: "Home", icon: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /> },
  { href: "/invoices", label: "Invoices", icon: <path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" /> },
  { href: "/cheques", label: "Cheques", icon: <path d="M3 6h18v12H3zM7 10h6M7 14h4M15 14h2" /> },
  { href: "/save", label: "Goals", icon: <path d="M12 3v18M3 12h18M5 5h14v14H5z" /> },
  { href: "/withdraw", label: "Withdraw", icon: <path d="M12 4v12M7 11l5 5 5-5M4 20h16" /> },
];

/** The board side's tabs (see ModeSwitch). */
export const BOARD_TABS: Tab[] = [
  {
    href: "/board",
    label: "My link",
    icon: <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />,
  },
  { href: "/board/products", label: "Products", icon: <path d="M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10" /> },
  {
    href: "/board/gift-cards",
    label: "Gift cards",
    icon: (
      <path d="M3 8h18v4H3zM5 12v9h14v-9M12 8v13M12 8C9 8 7 6.5 7 5a2 2 0 0 1 4 0c0 1.5 1 3 1 3zm0 0c3 0 5-1.5 5-3a2 2 0 0 0-4 0c0 1.5-1 3-1 3z" />
    ),
  },
  { href: "/board/orders", label: "Orders", icon: <path d="M8 6h13M8 12h13M8 18h13M3 6h1M3 12h1M3 18h1" /> },
];

const COLS: Record<number, string> = { 3: "grid-cols-3", 4: "grid-cols-4", 5: "grid-cols-5" };

/**
 * The signed-in app's main navigation: a bar along the bottom on phones (where NimBill mostly
 * runs, inside Nimiq Pay), a rail to the right of the page on wide screens.
 */
export function TabBar({ tabs = TABS }: { tabs?: Tab[] }) {
  const path = usePathname();
  return (
    <>
      {/* Keeps the last bit of the page clear of the fixed bar. */}
      <div
        aria-hidden
        className="no-print h-[calc(4rem+max(var(--safe-area-inset-bottom,0px),env(safe-area-inset-bottom,0px)))] lg:hidden"
      />
      {/* The larger of Nimiq Pay's injected inset and the browser's own: Nimiq Pay may report 0 while
          the web view still runs under the system gesture bar (Android edge to edge). */}
      <nav
        aria-label="Main"
        className={cx(
          "no-print fixed inset-x-0 bottom-0 z-20 border-t border-line bg-paper/95 pb-[max(var(--safe-area-inset-bottom,0px),env(safe-area-inset-bottom,0px))] backdrop-blur-md",
          "lg:inset-x-auto lg:top-24 lg:bottom-auto lg:left-[calc(50%+19.5rem)] lg:w-44 lg:rounded-2xl lg:border lg:bg-paper lg:p-1.5 lg:pb-1.5 lg:backdrop-blur-none",
        )}
      >
        <ul className={cx("mx-auto grid max-w-xl gap-1 px-2 py-1.5 lg:grid-cols-1 lg:p-0", COLS[tabs.length])}>
          {tabs.map((t) => {
            // A tab whose path starts another tab's ("/board" and "/board/products") only matches exactly.
            const on = tabs.some((o) => o.href !== t.href && o.href.startsWith(t.href)) ? path === t.href : path.startsWith(t.href);
            return (
              <li key={t.href}>
                <Link
                  href={t.href}
                  aria-current={on ? "page" : undefined}
                  // Phones: the highlight is a pill behind the icon only, so the label never sits
                  // flush against its edges. The side rail (lg) highlights the whole row.
                  className={cx(
                    "group flex h-[3.25rem] flex-col items-center justify-center gap-1 text-ink transition-[background-color,color] duration-150 lg:h-11 lg:flex-row lg:justify-start lg:gap-3 lg:rounded-xl lg:px-3",
                    on ? "lg:bg-ink lg:text-paper" : "lg:hover:bg-subtle",
                  )}
                >
                  <span
                    className={cx(
                      "flex h-7 w-14 items-center justify-center rounded-full transition-[background-color,color] duration-150 lg:h-auto lg:w-auto lg:bg-transparent lg:text-inherit",
                      on ? "bg-ink text-paper" : "group-hover:bg-subtle",
                    )}
                  >
                    <svg aria-hidden {...TAB_ICON}>
                      {t.icon}
                    </svg>
                  </span>
                  <span
                    className={cx(
                      "font-mono text-eyebrow uppercase lg:text-label lg:tracking-normal lg:normal-case",
                      on && "font-semibold",
                    )}
                  >
                    {t.label}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
