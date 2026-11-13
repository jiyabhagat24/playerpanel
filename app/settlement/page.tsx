"use client";
import { useState } from "react";
import { Calculator, CheckCheck, Eye, Lock } from "lucide-react";
import { Badge, Card, Confirm, ErrorText, Field, Overlay, PageHeader, Stat, Status, Table, useAct } from "@/components/ui";
import { WeekPicker, currentWeek } from "@/components/WeekPicker";
import { useStore } from "@/lib/store";
import { DeleteRecord } from "@/components/DeleteRecord";
import { dt, inr, weekLabel } from "@/lib/format";
import { sumMoney, weekRows } from "@/lib/calc";
import { useOwedCtx } from "@/components/OwedProvider";
import { DeductDialog, OwedBack } from "@/components/OwedBack";
import { supabase } from "@/lib/supabase";

export default function Settlement() {
  const { db, live, me, role, allowed, calculateWeek, advanceWeek, advanceCalc, notify, refresh } = useStore();
  const owed = useOwedCtx();
  const { err, run, setErr } = useAct();
  const [wk, setWk] = useState(currentWeek());
  const [one, setOne] = useState<null | { id: string; to: "approved" | "settled"; who: string; amount: number }>(null);
  const [deduct, setDeduct] = useState<null | { playerId: string; calcId: string; who: string; final: number; weekStart: string }>(null);
  const [confirm, setConfirm] = useState<null | "under_review" | "approved" | "settled">(null);
  const [adj, setAdj] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const [voidAdj, setVoidAdj] = useState<string | null>(null); const [reason, setReason] = useState("");
  const can = allowed("settlement"); // admins: approve, settle, adjust
  const canReview = allowed("rake"); // all staff: calculate and send to review
  const calcs = db.calcs.filter((c) => c.weekStart === wk);
  const has = (s: string) => calcs.some((c) => c.status === s);
  const entries = weekRows(db, wk); // one shared source for every number on this page
  const name = (id: string) => db.players.find((p) => p.id === id)?.name;

  // Final = net + adjustments. Everything below (totals, To pay, Owed back) is built from it.
  const row = (e: (typeof entries)[number]) => {
    const adjSum = e.calc ? owed.adjustmentsFor(e.calc.id) : 0;
    const final = e.calc ? owed.finalFor({ id: e.calc.id, net: e.net }) : e.net;
    return { ...e, adjSum, final, toPay: owed.payoutOf(final, e.calc?.id) };
  };
  const rows = entries.map(row);
  const toPayTotal = sumMoney(rows.map((r) => r.toPay));
  const adjTotal = sumMoney(rows.map((r) => r.adjSum));
  const outstanding = owed.outstanding();
  const refundTotal = owed.refundTotal();
  const weekAdjustments = owed.adjustments.filter((a) => calcs.some((c) => c.id === a.calc_id));

  const steps: { to: "under_review" | "approved" | "settled"; label: string; from: string; icon: JSX.Element; text: string }[] = [
    { to: "under_review", label: "Review Settlement", from: "pending", icon: <Eye size={14} />, text: "Move all pending calculations to Under Review." },
    { to: "approved", label: "Approve Settlement", from: "under_review", icon: <CheckCheck size={14} />, text: "Approving locks gross rakeback, credits and net for these players. Later changes need an adjustment entry." },
    { to: "settled", label: "Mark Settled", from: "approved", icon: <Lock size={14} />, text: "Confirm the payouts were made. Each settlement can only be processed once." },
  ];

  const addAdjustment = async (calcId: string, f: FormData) => {
    const c = db.calcs.find((x) => x.id === calcId)!;
    const amount = Number(f.get("amount")); const why = String(f.get("reason") || "").trim();
    if (!amount || !why) { setErr("Enter an amount and a reason."); return; }
    setBusy(true); setErr("");
    const before = owed.finalFor(c);
    const ins = await supabase!.from("settlement_adjustments").insert({ calc_id: calcId, player_id: c.playerId, amount, reason: why }).select("id").single();
    if (ins.error) { setBusy(false); setErr(ins.error.message); return; }
    await supabase!.from("ledger_entries").insert({ player_id: c.playerId, type: "adjustment", amount, reference_id: ins.data.id, description: `Settlement adjustment: ${why}`, created_by: me.id || null });
    await supabase!.from("audit_logs").insert({ actor_id: me.id || null, entity: "calculation", entity_id: calcId, action: "adjustment", old_value: inr(before), new_value: inr(before + amount), reason: why });
    setBusy(false); setAdj(null); notify("Adjustment recorded"); await Promise.all([owed.load(), refresh()]);
  };
  const doVoid = async (id: string) => {
    const a = owed.adjustments.find((x) => x.id === id)!;
    const { error } = await supabase!.from("settlement_adjustments").update({ voided_at: new Date().toISOString(), void_reason: reason.trim() }).eq("id", id);
    if (error) { setErr(error.message); return; }
    await supabase!.from("ledger_entries").insert({ player_id: a.player_id, type: "adjustment", amount: -a.amount, reference_id: id, description: `Voided adjustment: ${reason.trim()}`, created_by: me.id || null });
    setReason(""); notify("Adjustment voided"); await Promise.all([owed.load(), refresh()]);
  };

  return (
    <>
      <PageHeader title="Settlement" desc="Calculate, review, approve and settle each week. Approved history is never silently changed; corrections are adjustments, and they count." actions={<WeekPicker value={wk} onChange={setWk} />} />
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-6 mb-4">
        <Stat label="Refund due" value={owed.loaded ? inr(refundTotal) : "…"} tone={refundTotal > 0 ? "text-amber-600 dark:text-amber-300" : ""} hint="Money we must give back to players" />
        <Stat label="Gross rakeback" value={inr(sumMoney(rows.map((r) => r.gross)))} hint="What players earned back" />
        <Stat label="Credits deducted" value={inr(sumMoney(rows.map((r) => r.credits)))} hint="Advances taken this week" />
        <Stat label="Adjustments" value={inr(adjTotal)} hint="Small fixes added later (+ or −)" />
        <Stat label="To pay out" value={owed.loaded ? inr(toPayTotal) : "…"} tone="text-brand" hint="Money we pay players this week" />
        <Stat label="Owed back" value={owed.loaded ? inr(outstanding) : "…"} tone={outstanding > 0 ? "text-red-600 dark:text-red-400" : ""}
          hint="Money players owe us now" />
      </div>
      <div className="flex flex-wrap gap-2 mb-4">
        <button className="btn" disabled={!canReview} onClick={() => run(calculateWeek(wk), "Week calculated")}><Calculator size={14} />Calculate Week</button>
        {steps.map((s) => <button key={s.to} className="btn btn-primary" disabled={!(s.to === "under_review" ? canReview : can) || !has(s.from)} onClick={() => { setErr(""); setConfirm(s.to); }}>{s.icon}{s.label}</button>)}
        {!can && <span className="text-xs text-mute self-center">You can calculate and send to review. Only an admin can approve and settle.</span>}
      </div>
      <ErrorText text={err} />
      <Card title={`Week ${weekLabel(wk)}`} sub="To settle one player early (for example someone leaving mid-week): record their rake so far on the Rake page, then use the buttons on their row." pad={false}>
        <Table head={["Player", "Rake", "Rakeback %", "Gross rakeback", "Credits", "Net", "Adjustments", "Final settlement", "To pay", "Owed now", "Status", ""]} empty="No rake recorded for this week yet. Add rake on the Rake page."
          rows={rows.map((e) => {
            const ow = owed.owedNow(e.playerId), rf = owed.refundDue(e.playerId);
            return [
              <span key="n" className="font-medium">{name(e.playerId)}</span>, inr(e.rake), e.pct + "%", inr(e.gross), e.credits ? "−" + inr(e.credits) : "—",
              <span key="net" className={e.net < 0 ? "text-red-600 dark:text-red-400" : ""}>{inr(e.net)}</span>,
              e.adjSum ? <span key="adj" className="text-amber-600 dark:text-amber-300">{e.adjSum > 0 ? "+" : ""}{inr(e.adjSum)}</span> : "—",
              <strong key="f" className={e.final < 0 ? "text-red-600 dark:text-red-400" : ""}>{inr(e.final)}{e.final < 0 ? " (shortfall)" : ""}</strong>,
              e.toPay > 0 ? inr(e.toPay) : "—",
              ow > 0 ? <strong key="ow" className="text-red-600 dark:text-red-400">{inr(ow)}</strong>
                : rf > 0 ? <span key="ow" className="text-amber-600 dark:text-amber-300">Refund {inr(rf)}</span>
                : e.calc && ["approved", "settled"].includes(e.calc.status) && e.final < 0 ? <Badge key="ow" tone="green">Cleared</Badge> : "—",
              e.calc ? <Status key="s" s={e.calc.status} /> : <span key="s" className="text-mute">Not calculated</span>,
              !canReview ? "" : <span key="a" className="flex gap-1 flex-wrap">
                {!e.calc && <button className="btn btn-primary" onClick={() => run(calculateWeek(wk, e.playerId), "Calculated")}>Calculate</button>}
                {e.calc?.status === "pending" && <button className="btn btn-primary" onClick={() => run(advanceCalc(e.calc!.id, "under_review"), "Moved to review")}>Review</button>}
                {can && e.calc?.status === "under_review" && <button className="btn btn-primary" onClick={() => { setErr(""); setOne({ id: e.calc!.id, to: "approved", who: name(e.playerId) ?? "", amount: e.final }); }}>Approve</button>}
                {can && e.calc?.status === "approved" && <button className="btn btn-primary" onClick={() => { setErr(""); setOne({ id: e.calc!.id, to: "settled", who: name(e.playerId) ?? "", amount: e.toPay }); }}>Mark settled</button>}
                {can && live && e.calc && e.calc.status !== "settled" && e.toPay > 0 && ow > 0 && <button className="btn" onClick={() => setDeduct({ playerId: e.playerId, calcId: e.calc!.id, who: name(e.playerId) ?? "", final: e.final, weekStart: wk })}>Deduct owed</button>}
                {can && live && e.calc && ["approved", "settled"].includes(e.calc.status) && <button className="btn" onClick={() => { setErr(""); setAdj(e.calc!.id); }}>Adjust</button>}
              </span>];
          })} />
      </Card>

      {live && <div className="mt-4"><OwedBack owed={owed} /></div>}
      {weekAdjustments.length > 0 && <div className="mt-4"><Card title="Adjustments this week" sub="These are counted in Final settlement, To pay and Owed back." pad={false}>
        <Table head={["When", "Player", "Amount", "Reason", "By", "", ""]} rows={weekAdjustments.map((a) => [dt(a.created_at), name(a.player_id), <span key="a" className={a.voided_at ? "line-through text-mute" : "tabular-nums"}>{a.amount > 0 ? "+" : ""}{inr(a.amount)}</span>, a.reason,
          db.admins.find((x) => x.id === a.created_by)?.name ?? "—",
          a.voided_at ? <Badge key="v" tone="gray">Voided: {a.void_reason}</Badge> : role === "admin" ? <button key="v" className="btn btn-danger" onClick={() => { setReason(""); setVoidAdj(a.id); }}>Void</button> : "", <DeleteRecord key="x" table="settlement_adjustments" id={a.id} what="adjustment" onDone={owed.load} />])} /></Card></div>}

      {deduct && <DeductDialog owed={owed} target={deduct} onClose={() => setDeduct(null)} />}
      {one && (
        <Confirm title={one.to === "approved" ? `Approve ${one.who}?` : `Mark ${one.who} settled?`} confirm={one.to === "approved" ? "Approve" : "Mark settled"} onClose={() => setOne(null)}
          body={<><p>{one.to === "approved" ? "Approving locks this player's gross rakeback, credits and net for the week. Later changes need an adjustment entry." : "Confirm the payout was made. A settlement can only be processed once."}</p><p className="mt-2">{one.to === "approved" ? "Final settlement" : "To pay"}: <strong className="text-ink">{inr(one.amount)}</strong></p></>}
          onConfirm={() => { const r = advanceCalc(one.id, one.to); if (!r.ok) return r.error; notify(one.to === "approved" ? "Approved" : "Marked settled"); }} />
      )}
      {confirm && (() => { const s = steps.find((x) => x.to === confirm)!; return (
        <Confirm title={s.label} confirm={s.label} onClose={() => setConfirm(null)}
          body={<><p>{s.text}</p><p className="mt-2">To pay out this week: <strong className="text-ink">{inr(toPayTotal)}</strong></p></>}
          onConfirm={() => { const r = advanceWeek(wk, s.to); if (!r.ok) return r.error; notify(s.label + " done"); }} />); })()}
      {adj && (
        <Overlay title="Record adjustment" onClose={() => setAdj(null)}>
          <p className="text-mute mb-3">The approved calculation stays unchanged. The adjustment is recorded and <strong className="text-ink">counted</strong> in Final settlement, To pay and Owed back.</p>
          <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); addAdjustment(adj, new FormData(e.currentTarget)); }}>
            <Field label="Amount (+ we owe the player more, − less)"><input name="amount" type="number" step="0.01" className="input" required /></Field>
            <Field label="Reason (required)"><textarea name="reason" className="input" rows={2} required /></Field>
            <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={() => setAdj(null)}>Cancel</button><button className="btn btn-primary" disabled={busy}>Record</button></div>
            <ErrorText text={err} />
          </form>
        </Overlay>
      )}
      {voidAdj && (
        <Confirm title="Void this adjustment?" confirm="Void" danger onClose={() => setVoidAdj(null)}
          body={<><p>All totals are recalculated without it. The record stays visible, struck through.</p><textarea className="input mt-3" rows={2} placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason" /></>}
          onConfirm={() => { if (!reason.trim()) return "A reason is required."; doVoid(voidAdj); }} />
      )}
    </>
  );
}
