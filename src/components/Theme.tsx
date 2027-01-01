"use client";
import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";

/**
 * Colour themes. The signed-in app can be light (black and white) or dark (near-black with NIM
 * gold), or follow the phone. The choice is saved in this browser and set as data-theme on <html>,
 * where the tokens in globals.css pick it up. Public pages (invoices, receipts, the pay board,
 * cheques, docs, the landing page) always stay light: they are documents other people see.
 */
export type ThemePref = "system" | "light" | "dark";
export const THEME_PREFS: readonly { value: ThemePref; label: string }[] = [
  { value: "system", label: "Auto" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

const KEY = "nimbill-theme";
const EVENT = "nimbill-theme-change";

/** The signed-in app's own screens: the only pages that follow the chosen theme. */
const APP_EXACT = ["/", "/pay", "/new", "/send", "/settings", "/wallet", "/invoices", "/cheques", "/save", "/withdraw"];
const APP_PREFIX = ["/board", "/i/", "/c/"];

export function isAppPath(path: string): boolean {
  return (
    APP_EXACT.includes(path) || APP_PREFIX.some((p) => path === p || path.startsWith(p) || path.startsWith(p.replace(/\/$/, "") + "/"))
  );
}

function readPref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

function resolve(pref: ThemePref): "light" | "dark" {
  if (pref !== "system") return pref;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

// Pages that must stay light even on an app path (the signed-out landing page lives at "/").
let forcedLight = 0;

function apply(path: string) {
  const root = document.documentElement;
  if (forcedLight > 0 || !isAppPath(path)) delete root.dataset.theme;
  else root.dataset.theme = resolve(readPref());
}

/**
 * Runs before the first paint (inlined in <head>), so a dark-theme user never sees a white flash.
 * Kept in step with isAppPath and resolve above.
 */
export const THEME_SCRIPT = `(function(){try{var p=location.pathname,e=${JSON.stringify(APP_EXACT)},x=${JSON.stringify(APP_PREFIX)};
var app=e.indexOf(p)>=0||x.some(function(a){return p===a||p.startsWith(a)||p.startsWith(a.replace(/\\/$/,"")+"/")||a.endsWith("/")&&p.startsWith(a)});if(!app)return;
var v=localStorage.getItem("${KEY}");if(v!=="light"&&v!=="dark")v=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";
document.documentElement.setAttribute("data-theme",v)}catch(_){}})();`;

/** Keeps data-theme right as the user moves between pages, changes the setting, or the phone switches. */
export function ThemeSync() {
  const path = usePathname();
  useEffect(() => {
    apply(path);
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const again = () => apply(path);
    media.addEventListener("change", again);
    window.addEventListener(EVENT, again);
    window.addEventListener("storage", again);
    return () => {
      media.removeEventListener("change", again);
      window.removeEventListener(EVENT, again);
      window.removeEventListener("storage", again);
    };
  }, [path]);
  return null;
}

/** For a page at an app path that must still look light, like the signed-out landing page. */
export function useForceLight() {
  const path = usePathname();
  useEffect(() => {
    forcedLight += 1;
    apply(path);
    return () => {
      forcedLight -= 1;
      apply(path);
    };
  }, [path]);
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

/** The saved choice and a setter, for Settings. */
export function useThemePref(): [ThemePref, (pref: ThemePref) => void] {
  const pref = useSyncExternalStore(subscribe, readPref, () => "system" as ThemePref);
  const set = (next: ThemePref) => {
    try {
      if (next === "system") localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, next);
    } catch {
      // Private mode without storage: the choice lasts until the page reloads.
    }
    window.dispatchEvent(new Event(EVENT));
  };
  return [pref, set];
}
