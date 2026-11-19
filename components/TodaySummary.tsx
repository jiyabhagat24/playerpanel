"use client";
import { useEffect, useState } from "react";
import { Card, Stat } from "./ui";
import { useStore } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import { bizDayStart, inr } from "@/lib/format";
import { money, sumMoney } from "@/lib/calc";
import { useOwedCtx } from "@/components/OwedProvider";

interface Data { payouts: number; routed: number; self: number; pending: number; bonuses: number }

/** Admin-only: today's (IST) buy-in and cashout totals. */
export function TodaySummary() {
  const { db, live, allowed } = useStore();
  const owedApi = useOwedCtx();
  const [d, setD] = useState<Data | null>(null);
  const dayStart = bizDayStart;

  useEffect(() => {
    if (!supabase || !live) return;
    const load = async () => {
      const [pay, bon, cos, all] = await Promise.all([
        supabase!.from("cashout_payments").select("kind,amount").is("voided_at", null).gte("created_at", dayStart()),
        supabase!.from("bonuses").select("amount").is("voided_at", null).gte("given_at", dayStart()),
        supabase!.from("cashouts").select("id,amount").eq("status", "open"),
        supabase!.from("cashout_payments").select("cashout_id,amount").is("voided_at", null),
      ]);
      const sum = (rows: { amount: number | string }[] | null) => sumMoney((rows ?? []).map((r) => Number(r.amount)));
      const paidBy: Record<string, number> = {};
      (all.data ?? []).forEach((p) => { paidBy[p.cashout_id] = money((paidBy[p.cashout_id] ?? 0) + Number(p.amount)); });
      setD({
        payouts: sum((pay.data ?? []).filter((p) => p.kind === "payout")),
        routed: sum((pay.data ?? []).filter((p) => p.kind === "buyin")),
        self: sum((pay.data ?? []).filter((p) => p.kind === "self")),
        pending: sumMoney((cos.data ?? []).map((c) => Math.max(0, money(Number(c.amount) - (paidBy[c.id] ?? 0))))),
        bonuses: sum(bon.data),
      });
    };
    load(); const t = setInterval(load, 30000);
    window.addEventListener("data-changed", load);
    return () => { clearInterval(t); window.removeEventListener("data-changed", load); };
  }, [live]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!live || !allowed("admin")) return null;
  const start = dayStart();
  const today = db.payments.filter((p) => p.status === "verified" && p.verifiedAt && p.verifiedAt >= start);
  const direct = sumMoney(today.map((p) => p.amount)); // every accepted buy-in
  const ourUpi = sumMoney(today.filter((p) => p.accountId).map((p) => p.amount)); // player-to-player has no account of ours
  const x = d ?? { payouts: 0, routed: 0, self: 0, pending: 0, bonuses: 0 };
  return (
    <div className="mb-5">
      <Card title="Today's summary" sub="Admins only · today = 12 PM to 6 AM IST">
        <div className="grid gap-3 grid-cols-2 lg:grid-cols-6">
          <Stat label="Total buy-in" value={inr(sumMoney([direct, x.routed]))} hint="All money players added today" />
          <Stat label="Total cashout" value={inr(sumMoney([x.payouts, x.routed, x.self]))} hint="All money paid out today (incl. self cashouts)" />
          <Stat label="Net through our UPI" value={inr(money(ourUpi - x.payouts))} hint="Money in minus money out (our UPI)" />
          <Stat label="Cashout still pending" value={inr(x.pending)} tone="text-brand" hint="Cashouts we still have to pay" />
          <Stat label="Rakeback & freebies given" value={inr(x.bonuses)} hint="Bonuses given today" />
          <Stat label="Owed back by players" value={owedApi.loaded ? inr(owedApi.outstanding()) : "…"} tone={owedApi.outstanding() > 0 ? "text-red-600 dark:text-red-400" : ""} hint="Money players owe us now" />
        </div>
        {!d && <p className="text-xs text-mute mt-2">Loading…</p>}
      </Card>
    </div>
  );
}
