"use client";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { finalOf, isLocked, money, positionOf, sumMoney } from "@/lib/calc";
import { useStore } from "@/lib/store";

export interface OwedEvent {
  id: string; player_id: string; kind: "repayment" | "deduction" | "refund"; amount: number; calc_id: string | null;
  note: string | null; proof_path: string | null; created_by: string | null; created_at: string; voided_at: string | null; void_reason: string | null;
}
export interface Adjustment {
  id: string; calc_id: string; player_id: string; amount: number; reason: string; created_by: string | null; created_at: string; voided_at: string | null; void_reason: string | null;
}

/**
 * The ONE source for adjustments and owed balances. Shortfalls are derived from the approved weeks (with their
 * adjustments), so changing an adjustment, repayment or refund can never leave two numbers disagreeing.
 */
export function useOwed(enabled: boolean) {
  const { db } = useStore();
  const [events, setEvents] = useState<OwedEvent[]>([]);
  const [adjustments, setAdjustments] = useState<Adjustment[]>([]);
  const [loaded, setLoaded] = useState(false); // false until the first answer arrives, so screens show "…" instead of a wrong 0
  const load = useCallback(async () => {
    if (!supabase) return;
    const [a, b] = await Promise.all([
      supabase.from("owed_balances").select("*").neq("kind", "shortfall").order("created_at", { ascending: false }).limit(3000),
      supabase.from("settlement_adjustments").select("*").order("created_at", { ascending: false }).limit(3000),
    ]);
    setEvents((a.data ?? []).map((e) => ({ ...e, amount: Number(e.amount) })) as OwedEvent[]);
    setAdjustments((b.data ?? []).map((e) => ({ ...e, amount: Number(e.amount) })) as Adjustment[]);
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!enabled || !supabase) { setEvents([]); setAdjustments([]); setLoaded(false); return; }
    load();
    const ch = supabase.channel("owed-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "owed_balances" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "settlement_adjustments" }, load).subscribe();
    return () => { supabase!.removeChannel(ch); };
  }, [enabled, load]);

  const okEv = events.filter((e) => !e.voided_at);
  const okAdj = adjustments.filter((a) => !a.voided_at);
  const adjustmentsFor = (calcId: string) => sumMoney(okAdj.filter((a) => a.calc_id === calcId).map((a) => a.amount));
  const finalFor = (c: { id: string; net: number }) => finalOf(c.net, adjustmentsFor(c.id));
  const deductedFor = (calcId: string) => sumMoney(okEv.filter((e) => e.kind === "deduction" && e.calc_id === calcId).map((e) => e.amount));

  const shortfallOf = (pid: string) => sumMoney(db.calcs.filter((c) => c.playerId === pid && isLocked(c)).map((c) => Math.max(0, -finalFor(c))));
  const clearedOf = (pid: string) => sumMoney(okEv.filter((e) => e.player_id === pid && e.kind !== "refund").map((e) => e.amount));
  const refundedOf = (pid: string) => sumMoney(okEv.filter((e) => e.player_id === pid && e.kind === "refund").map((e) => e.amount));
  const position = (pid: string) => positionOf([shortfallOf(pid)], clearedOf(pid), refundedOf(pid));
  const owedNow = (pid: string) => Math.max(0, position(pid));
  const refundDue = (pid: string) => Math.max(0, -position(pid));

  const playerIds = [...new Set([...db.calcs.filter(isLocked).map((c) => c.playerId), ...events.map((e) => e.player_id)])];
  return {
    loaded, events, adjustments, load, adjustmentsFor, finalFor, deductedFor, shortfallOf, clearedOf, owedNow, refundDue, playerIds,
    /** Total still owed to us, across all players. */
    outstanding: () => sumMoney(playerIds.map(owedNow)),
    /** Total we owe back to players who paid back more than they ended up owing. */
    refundTotal: () => sumMoney(playerIds.map(refundDue)),
    /** Cash actually paid out for a week: a positive final, less anything deducted from it. */
    payoutOf: (final: number, calcId?: string) => (final > 0 ? Math.max(0, money(final - (calcId ? deductedFor(calcId) : 0))) : 0),
  };
}
export type OwedApi = ReturnType<typeof useOwed>;
