"use client";
import { useCallback, useEffect, useState } from "react";
import { posthog } from "posthog-js";
import { api, type MerchantInfo } from "./api";
import { getNimiq, walletErrorMessage } from "./nimiq";

let cache: MerchantInfo | null | undefined;

const FORGOT_DETAILS = "nimbill.posthog-details-removed";

/**
 * Tie this browser's events to the merchant's wallet address, and nothing else: PostHog holds no
 * email or name. Until November 2026 they were sent here, so each browser removes them from the
 * merchant's PostHog profile once.
 */
function identifyMerchant(merchant: MerchantInfo) {
  posthog.identify(merchant.address);
  try {
    if (localStorage.getItem(FORGOT_DETAILS) === merchant.address) return;
    posthog.capture("$set", { $unset: ["email", "name"] });
    localStorage.setItem(FORGOT_DETAILS, merchant.address);
  } catch {
    // Storage blocked (private mode): skip; the next browser that can will do it.
  }
}
const listeners = new Set<(m: MerchantInfo | null) => void>();
function publish(m: MerchantInfo | null) {
  cache = m;
  listeners.forEach((l) => l(m));
}

export function useSession() {
  const [merchant, setMerchant] = useState<MerchantInfo | null | undefined>(cache);
  useEffect(() => {
    listeners.add(setMerchant);
    if (cache === undefined) {
      api<{ merchant: MerchantInfo | null }>("/api/auth/me")
        .then((r) => {
          if (r.merchant) identifyMerchant(r.merchant);
          publish(r.merchant);
        })
        .catch(() => publish(null));
    }
    return () => {
      listeners.delete(setMerchant);
    };
  }, []);
  return { merchant, loading: merchant === undefined, setMerchant: publish };
}

/** Sign in by signing a one-time challenge in Nimiq Pay. Returns an error message, or null on success/cancel. */
export function useSignIn() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const signIn = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const nimiq = await getNimiq();
      const { message } = await api<{ message: string }>("/api/auth/challenge");
      const { publicKey, signature } = await nimiq.sign(message);
      const { merchant } = await api<{ merchant: MerchantInfo }>("/api/auth/verify", {
        body: { message, publicKey, signature },
      });
      if (cache && cache.address !== merchant.address) posthog.reset();
      identifyMerchant(merchant);
      publish(merchant);
    } catch (e) {
      const msg = walletErrorMessage(e);
      setError(msg);
    } finally {
      setBusy(false);
    }
  }, []);
  return { signIn, busy, error };
}

export async function signOut() {
  await api("/api/auth/logout", { method: "POST" }).catch(() => {});
  posthog.reset();
  publish(null);
}
