"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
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

export function Header({ back }: { back?: string }) {
  const { merchant } = useSession();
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

/** Kept as a no-op export: there is one set of tabs now, so nothing to switch between. */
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

type Tab = { href: string; label: string; icon: ReactNode; /** Other pages that belong under this tab. */ also?: string[] };

/** The app's four places. The + button between them opens everything you can start (see NewMenu). */
export const TABS: Tab[] = [
  { href: "/", label: "Home", icon: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /> },
  { href: "/invoices", label: "Invoices", icon: <path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" /> },
  {
    href: "/board",
    label: "Board",
    also: ["/board/"],
    icon: <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />,
  },
  { href: "/wallet", label: "Wallet", also: ["/cheques", "/save", "/withdraw"], icon: <path d="M3 7h18v13H3zM16 13h2M5 7l2-3h10l2 3" /> },
];

/** @deprecated The board no longer has its own tabs; kept so old imports still build. */
export const BOARD_TABS = TABS;

function isOn(tab: Tab, path: string) {
  if (tab.href === "/") return path === "/";
  return path === tab.href || (tab.also ?? []).some((p) => (p.endsWith("/") ? path.startsWith(p) : path === p));
}

type Action = { label: string; detail: string; href: string; icon: ReactNode };

/** Everything you can start from anywhere, behind the + button. */
const ACTIONS: Action[] = [
  { label: "New invoice", detail: "Bill a client in NIM or USDT", href: "/new", icon: <path d="M12 5v14M5 12h14" /> },
  { label: "Send", detail: "To anyone on NimBill, by their tag", href: "/send", icon: <path d="M7 17L17 7M9 7h8v8" /> },
  { label: "Pay", detail: "An invoice, by its number", href: "/pay", icon: <path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" /> },
  {
    label: "Write a cheque",
    detail: "Send NIM as a link or QR code",
    href: "/cheques",
    icon: <path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" />,
  },
  {
    label: "Cash a cheque",
    detail: "Paste a code or open a link",
    href: "/cheques#cash",
    icon: (
      <>
        <path d="M3 7h18v10H3z" />
        <circle cx="12" cy="12" r="2" />
      </>
    ),
  },
];

/** The + button's sheet: slides up on phones, a small window on wider screens. Built on <dialog>. */
function NewMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={dialog}
      aria-labelledby="new-menu-title"
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && dialog.current?.close()}
      className={cx(
        "fixed m-0 mt-auto w-full max-w-none rounded-t-3xl border-t border-line bg-paper p-0 text-ink",
        // Always a dark scrim, in either theme (ink is near-white in the dark one).
        "sheet-up backdrop:bg-black/60 sm:m-auto sm:max-w-sm sm:rounded-3xl sm:border",
      )}
    >
      <div className="p-4 pb-[max(1rem,var(--safe-area-inset-bottom,0px),env(safe-area-inset-bottom,0px))]">
        <div className="mb-2 flex items-center justify-between px-2">
          <h2 id="new-menu-title" className="text-title">
            Start something
          </h2>
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            aria-label="Close"
            className="flex h-11 w-11 items-center justify-center rounded-full transition-colors duration-150 hover:bg-subtle"
          >
            <svg aria-hidden {...TAB_ICON} width={18} height={18}>
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <ul className="space-y-1">
          {ACTIONS.map((a, i) => (
            <li key={a.href}>
              <Link
                href={a.href}
                onClick={() => dialog.current?.close()}
                className="flex min-h-14 items-center gap-3 rounded-xl px-2 py-2 transition-colors duration-150 hover:bg-subtle"
              >
                <span
                  aria-hidden
                  className={cx(
                    "flex h-11 w-11 shrink-0 items-center justify-center rounded-full",
                    i === 0 ? "bg-accent text-on-accent" : "bg-subtle text-ink",
                  )}
                >
                  <svg {...TAB_ICON} width={20} height={20}>
                    {a.icon}
                  </svg>
                </span>
                <span className="min-w-0">
                  <span className="block text-title-sm">{a.label}</span>
                  <span className="block text-body-sm text-muted">{a.detail}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </dialog>
  );
}

/**
 * The signed-in app's main navigation: a floating dock along the bottom on phones (where NimBill
 * mostly runs, inside Nimiq Pay), a rail down the left on wide screens. Four places and a + button.
 */
export function TabBar() {
  const path = usePathname();
  const [menu, setMenu] = useState(false);
  const item = (t: Tab) => {
    const on = isOn(t, path);
    return (
      <li key={t.href}>
        <Link
          href={t.href}
          aria-current={on ? "page" : undefined}
          aria-label={t.label}
          title={t.label}
          className={cx(
            "flex h-12 w-14 items-center justify-center rounded-full transition-[background-color,color] duration-150 lg:h-12 lg:w-12",
            on ? "bg-dock-on text-dock-on-fg" : "text-dock-muted hover:text-dock-on-fg",
          )}
        >
          <svg aria-hidden {...TAB_ICON}>
            {t.icon}
          </svg>
        </Link>
      </li>
    );
  };
  return (
    <>
      {/* Keeps the last bit of the page clear of the floating dock. */}
      <div
        aria-hidden
        className="no-print h-[calc(6rem+max(var(--safe-area-inset-bottom,0px),env(safe-area-inset-bottom,0px)))] lg:hidden"
      />
      {/* The larger of Nimiq Pay's injected inset and the browser's own: Nimiq Pay may report 0 while
          the web view still runs under the system gesture bar (Android edge to edge). */}
      <nav
        aria-label="Main"
        className={cx(
          "no-print fixed inset-x-0 bottom-[calc(0.75rem+max(var(--safe-area-inset-bottom,0px),env(safe-area-inset-bottom,0px)))] z-20 flex justify-center px-4",
          "lg:inset-x-auto lg:top-1/2 lg:bottom-auto lg:left-6 lg:-translate-y-1/2 lg:px-0",
        )}
      >
        <ul className="flex items-center gap-1 rounded-full bg-dock p-1.5 shadow-md lg:flex-col">
          {item(TABS[0])}
          {item(TABS[1])}
          <li>
            <button
              type="button"
              aria-haspopup="dialog"
              aria-expanded={menu}
              aria-label="Start something new"
              title="New"
              onClick={() => setMenu(true)}
              className="mx-1 flex h-12 w-12 items-center justify-center rounded-full bg-dock-plus text-dock-plus-fg transition-[scale] duration-150 motion-safe:active:scale-95 lg:mx-0 lg:my-1"
            >
              <svg aria-hidden {...TAB_ICON}>
                <path d="M12 5v14M5 12h14" />
              </svg>
            </button>
          </li>
          {item(TABS[2])}
          {item(TABS[3])}
        </ul>
      </nav>
      <NewMenu open={menu} onClose={() => setMenu(false)} />
    </>
  );
}
