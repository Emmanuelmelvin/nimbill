"use client";
import { useEffect, useState } from "react";
import { CoinAmount, Stat } from "@/components/ui";
import { api } from "@/lib/client/api";

type Stats = {
  invoicesCreated: number;
  groups: { isDemo: boolean; asset: "NIM" | "USDT"; count: number; amount: string }[];
};

/** Today's numbers from /api/stats, so the proposal never quotes stale usage. Demo invoices are left out. */
export function LiveUsage() {
  const [s, setS] = useState<Stats | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    api<Stats>("/api/stats")
      .then(setS)
      .catch(() => setFailed(true));
  }, []);

  const real = s?.groups.filter((g) => !g.isDemo) ?? [];
  const paid = real.reduce((n, g) => n + g.count, 0);
  const paidInNim = real.filter((g) => g.asset === "NIM").reduce((n, g) => n + g.count, 0);
  const nim = real.filter((g) => g.asset === "NIM").reduce((n, g) => n + Number(g.amount), 0);
  const dash = failed ? "Not available" : "…";

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <Stat label="Invoices created" value={s ? s.invoicesCreated : dash} />
      <Stat label="Invoices paid" value={s ? paid : dash} />
      <Stat label="Paid in NIM" value={s ? `${paidInNim} of ${paid}` : dash} sub="on the Nimiq chain" />
      <Stat label="NIM received" value={s ? <CoinAmount units={nim} asset="NIM" /> : dash} />
    </div>
  );
}
