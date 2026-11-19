"use client";
import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Badge, Card, Stat, Table, useOnDataChange } from "./ui";
import { useStore } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import { addDays, bizDay, bizDayEnd, dt, inr, label, abc } from "@/lib/format";
import { money, sumMoney } from "@/lib/calc";

interface Cashout { id: string; player_id: string | null; display_name: string; amount: number; status: "open" | "hold" | "cancelled"; created_at: string }
interface Pay { id: string; cashout_id: string; kind: "payout" | "buyin" | "self"; amount: number; from_player_id: string | null; created_at: string; voided_at: string | null }
interface Bonus { id: string; player_id: string; kind: string; amount: number; note: string | null; given_at: string; voided_at: string | null }

/**
 * End-of-day closing view. A "day" is the panel day: 12 PM to 6 AM IST the next morning.
 * Shows what was collected and paid out that day, then what is still pending at the end of it.
 */
export function DayClose() {
  const { db, live, allowed } = useStore();
  const [day, setDay] = useState(bizDay());
  const [player, setPlayer] = useState("all");
  const [cos, setCos] = useState<Cashout[]>([]); const [pays, setPays] = useState<Pay[]>([]); const [bonuses, setBonuses] = useState<Bonus[]>([]);
  const [loaded, setLoaded] = useState(false); const [err, setErr] = useState("");

  const load = useCallback(async () => {
    if (!supabase) return;
    const [a, b, c] = await Promise.all([
      supabase.from("cashouts").select("id,player_id,display_name,amount,status,created_at").order("created_at", { ascending: false }).limit(2000),
      supabase.from("cashout_payments").select("id,cashout_id,kind,amount,from_player_id,created_at,voided_at").order("created_at", { ascending: false }).limit(5000),
      supabase.from("bonuses").select("id,player_id,kind,amount,note,given_at,voided_at").order("given_at", { ascending: false }).limit(3000),
    ]);
    const e = a.error ?? b.error ?? c.error; if (e) { setErr(e.message); return; }
    setErr("");
    setCos((a.data ?? []).map((x) => ({ ...x, amount: Number(x.amount) })) as Cashout[]);
    setPays((b.data ?? []).map((x) => ({ ...x, amount: Number(x.amount) })) as Pay[]);
    setBonuses((c.data ?? []).map((x) => ({ ...x, amount: Number(x.amount) })) as Bonus[]);
    setLoaded(true);
  }, []);
  useOnDataChange(load);
  useEffect(() => { if (!live) return; load(); const t = setInterval(() => { if (!document.hidden) load(); }, 30000); return () => clearInterval(t); }, [live, load]);

  if (!live || !allowed("support")) return null;

  const endMs = Date.parse(bizDayEnd(day)); // moment the chosen day closes
  const before = (t: string) => Date.parse(t) < endMs; // timestamps come in mixed formats, so compare as numbers
  const today = bizDay();
  const who = (id: string | null) => db.players.find((p) => p.id === id)?.name ?? "—";
  const mine = (id: string | null) => player === "all" || id === player;

  // 1. Collection that day: verified payments + buy-ins routed through a cashout.
  const collected = db.payments.filter((p) => p.status === "verified" && p.verifiedAt && bizDay(p.verifiedAt) === day && mine(p.playerId));
  const routed = pays.filter((p) => p.kind === "buyin" && !p.voided_at && bizDay(p.created_at) === day && mine(p.from_player_id));
  const collection = sumMoney([...collected.map((p) => p.amount), ...routed.map((p) => p.amount)]);

  // 2. Cashout we paid that day.
  const cashoutOf = (id: string) => cos.find((c) => c.id === id);
  const payouts = pays.filter((p) => (p.kind === "payout" || p.kind === "self") && !p.voided_at && bizDay(p.created_at) === day && mine(cashoutOf(p.cashout_id)?.player_id ?? null));
  const paidOut = sumMoney(payouts.map((p) => p.amount));

  // 3. Cashouts still pending when the day closed (asked for before then, not fully paid by then).
  const pending = cos.filter((c) => before(c.created_at) && c.status !== "cancelled" && mine(c.player_id)).map((c) => {
    const paid = sumMoney(pays.filter((p) => p.cashout_id === c.id && !p.voided_at && before(p.created_at)).map((p) => p.amount));
    return { c, left: Math.max(0, money(c.amount - paid)) };
  }).filter((r) => r.left > 0);
  const pendingTotal = sumMoney(pending.map((r) => r.left));
  const holdTotal = sumMoney(pending.filter((r) => r.c.status === "hold").map((r) => r.left));

  // 4. Credits given up to the end of the day, and which of them were not yet settled by then.
  const settledBy = (c: { playerId: string; date: string }) => {
    const calc = db.calcs.find((x) => x.playerId === c.playerId && c.date >= x.weekStart && c.date <= x.weekEnd);
    const s = calc && db.settlements.find((x) => x.calcId === calc.id && x.settledAt);
    return !!s && before(s.settledAt!);
  };
  const credits = db.credits.filter((c) => c.status === "approved" && c.date <= day && mine(c.playerId))
    .map((c) => ({ c, cleared: settledBy(c) })).sort((a, b) => b.c.date.localeCompare(a.c.date) || b.c.createdAt.localeCompare(a.c.createdAt));
  const creditPending = sumMoney(credits.filter((r) => !r.cleared).map((r) => r.c.amount));
  const creditAll = sumMoney(credits.map((r) => r.c.amount));

  // 5. Freebies and bonuses given that day.
  const given = bonuses.filter((b) => !b.voided_at && bizDay(b.given_at) === day && mine(b.player_id));
  const givenTotal = sumMoney(given.map((b) => b.amount));
  const split = ["rakeback", "freebie", "other"].map((k) => `${label(k)} ${inr(sumMoney(given.filter((b) => b.kind === k).map((b) => b.amount)))}`).join(" · ");

  const dayLabel = new Date(day + "T00:00:00").toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  return (
    <div className="mt-8">
      <Card title="Day closing" sub="A day runs 12 PM to 6 AM the next morning (IST). Pick a day and, if you like, one player." pad={false}
        actions={<div className="flex flex-wrap items-center gap-2">
          <button className="btn !px-2" aria-label="Previous day" onClick={() => setDay(addDays(day, -1))}><ChevronLeft size={14} /></button>
          <input type="date" className="input !w-auto" value={day} max={today} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label="Day" />
          <button className="btn !px-2" aria-label="Next day" disabled={day >= today} onClick={() => setDay(addDays(day, 1))}><ChevronRight size={14} /></button>
          <button className="btn" onClick={() => setDay(today)}>Today</button>
          <select className="input !w-auto" value={player} onChange={(e) => setPlayer(e.target.value)} aria-label="Player"><option value="all">All players</option>{abc(db.players.filter((p) => !p.deletedAt)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        </div>}>
        <div className="p-4">
          <p className="text-xs text-mute mb-3">{dayLabel}{day === today ? " (today, still open)" : ""} · {player === "all" ? "All players" : who(player)}{!loaded ? " · Loading…" : ""}{err ? " · " + err : ""}</p>
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-5">
            <Stat label="Collection" value={inr(collection)} hint="Money players added that day" />
            <Stat label="Cashout paid" value={inr(paidOut)} hint="Paid on our UPI + self cashouts that day" />
            <Stat label="Pending cashouts" value={inr(pendingTotal)} tone={pendingTotal > 0 ? "text-orange-600 dark:text-orange-300" : ""} hint={holdTotal ? `At day end, incl. ${inr(holdTotal)} on hold` : "Still to pay at day end"} />
            <Stat label="Credit pending" value={inr(creditPending)} tone={creditPending > 0 ? "text-orange-600 dark:text-orange-300" : ""} hint={`Of ${inr(creditAll)} given till day end`} />
            <Stat label="Freebies & bonuses" value={inr(givenTotal)} hint={split} />
          </div>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2 mt-4">
        <Card title="Pending cashouts at day end" sub={`${pending.length} still to pay`} pad={false}>
          <Table head={["Player", "Asked", "Amount", "Still to pay", "Status"]} empty={loaded ? "Nothing pending at the end of this day." : "Loading…"}
            rows={pending.map(({ c, left }) => [<span key="n" className="font-medium">{c.player_id ? who(c.player_id) : c.display_name}</span>, dt(c.created_at), inr(c.amount), <strong key="l">{inr(left)}</strong>, c.status === "hold" ? <Badge key="s" tone="amber">On hold</Badge> : <Badge key="s" tone="gray">Open</Badge>])} />
        </Card>
        <Card title="Credit list till day end" sub={`${credits.length} credits · ${inr(creditPending)} pending`} pad={false}>
          <Table head={["Date", "Player", "Amount", "Reason", "Status"]} empty="No credits till this day."
            rows={credits.map(({ c, cleared }) => [c.date, <span key="n" className="font-medium">{c.playerId ? who(c.playerId) : c.holderName}</span>, inr(c.amount), c.reason, cleared ? <Badge key="s" tone="green">Settled</Badge> : <Badge key="s" tone="amber">Pending</Badge>])} />
        </Card>
        <Card title="Collection that day" sub={`${collected.length + routed.length} entries · ${inr(collection)}`} pad={false}>
          <Table head={["When", "Player", "Type", "Amount"]} empty="No collection on this day."
            rows={[
              ...collected.map((p) => ({ at: p.verifiedAt!, who: who(p.playerId), type: "Payment " + p.code + (p.accountId ? "" : " (player to player)"), amt: p.amount })),
              ...routed.map((p) => ({ at: p.created_at, who: who(p.from_player_id), type: "Buy-in via cashout", amt: p.amount })),
            ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).map((r, i) => [dt(r.at), <span key={i} className="font-medium">{r.who}</span>, r.type, inr(r.amt)])} />
        </Card>
        <Card title="Cashout paid that day" sub={`${payouts.length} payouts · ${inr(paidOut)}`} pad={false}>
          <Table head={["When", "Player", "Amount"]} empty="No cashout paid on this day."
            rows={payouts.map((p) => { const c = cashoutOf(p.cashout_id); return [dt(p.created_at), <span key={p.id} className="font-medium">{c?.player_id ? who(c.player_id) : c?.display_name ?? "—"}</span>, inr(p.amount)]; })} />
        </Card>
        <div className="lg:col-span-2"><Card title="Freebies & bonuses that day" sub={`${given.length} entries · ${inr(givenTotal)}`} pad={false}>
          <Table head={["When", "Player", "Type", "Amount", "Note"]} empty="Nothing given on this day."
            rows={given.map((b) => [dt(b.given_at), <span key={b.id} className="font-medium">{who(b.player_id)}</span>, label(b.kind), inr(b.amount), b.note || "—"])} />
        </Card></div>
      </div>
    </div>
  );
}
