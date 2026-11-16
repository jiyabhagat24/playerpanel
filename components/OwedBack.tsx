"use client";
import { useState } from "react";
import { Badge, Card, Confirm, ErrorText, Field, Overlay, Table } from "./ui";
import type { OwedApi, OwedEvent } from "./useOwed";
import { useStore } from "@/lib/store";
import { DeleteRecord } from "@/components/DeleteRecord";
import { PROOF_BUCKET, supabase } from "@/lib/supabase";
import { isLocked, money } from "@/lib/calc";
import { dt, inr, weekLabel } from "@/lib/format";

type LedgerType = "repayment" | "owed_deduction" | "owed_refund";
const LEDGER: Record<OwedEvent["kind"], { type: LedgerType; sign: 1 | -1; text: string }> = {
  repayment: { type: "repayment", sign: 1, text: "Player repaid owed balance" },
  deduction: { type: "owed_deduction", sign: -1, text: "Owed balance deducted from settlement" },
  refund: { type: "owed_refund", sign: -1, text: "Refund paid to player (they had repaid more than they owed)" },
};
/** Every money movement is also posted to the ledger so All Transactions always agrees with the balances. */
async function ledger(playerId: string, amount: number, type: LedgerType, ref: string, description: string, by: string) {
  return supabase!.from("ledger_entries").insert({ player_id: playerId, type, amount, reference_id: ref, description, created_by: by || null });
}

/** "Who owes us how much right now" (and who we owe a refund), with repayments, refunds and history. */
export function OwedBack({ owed }: { owed: OwedApi }) {
  const { db, me, role, allowed, notify, refresh } = useStore();
  const [rec, setRec] = useState<null | { pid: string; kind: "repayment" | "refund" }>(null);
  const [hist, setHist] = useState<string | null>(null);
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const [voiding, setVoiding] = useState<string | null>(null); const [reason, setReason] = useState("");
  const name = (id: string) => db.players.find((p) => p.id === id)?.name ?? "—";
  const rows = owed.playerIds.map((id) => ({ id, now: owed.owedNow(id), refund: owed.refundDue(id) })).filter((r) => r.now > 0 || r.refund > 0).sort((a, b) => b.now + b.refund - (a.now + a.refund));
  const staff = allowed("support");

  const record = async (pid: string, kind: "repayment" | "refund", f: FormData) => {
    setBusy(true); setErr("");
    try {
      const file = f.get("proof") as File | null; let proof: string | null = null;
      if (file?.size) {
        if (file.size > 2097152 || !["image/png", "image/jpeg", "image/webp"].includes(file.type)) throw new Error("Screenshot must be PNG/JPEG/WebP up to 2 MB.");
        proof = `owed/${crypto.randomUUID()}.${file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg"}`;
        const up = await supabase!.storage.from(PROOF_BUCKET).upload(proof, file, { contentType: file.type });
        if (up.error) throw new Error("Upload failed: " + up.error.message);
      }
      const amount = Number(f.get("amount"));
      const ins = await supabase!.from("owed_balances").insert({ player_id: pid, kind, amount, note: String(f.get("note") || "").trim() || null, proof_path: proof }).select("id").single();
      if (ins.error) throw new Error(ins.error.message);
      const L = LEDGER[kind];
      const lg = await ledger(pid, L.sign * amount, L.type, ins.data.id, L.text, me.id);
      if (lg.error) throw new Error("Saved, but the ledger entry failed: " + lg.error.message);
      setRec(null); notify(kind === "repayment" ? "Repayment recorded" : "Refund recorded"); await Promise.all([owed.load(), refresh()]);
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  const doVoid = async (id: string) => {
    const ev = owed.events.find((e) => e.id === id)!;
    const { error } = await supabase!.from("owed_balances").update({ voided_at: new Date().toISOString(), void_reason: reason.trim() }).eq("id", id);
    if (error) return error.message;
    const L = LEDGER[ev.kind];
    await ledger(ev.player_id, -L.sign * ev.amount, L.type, id, `Voided: ${reason.trim()}`, me.id);
    setReason(""); notify("Voided"); await Promise.all([owed.load(), refresh()]);
  };

  // ---- history for one player: derived shortfalls, adjustments, repayments, deductions, refunds
  const histRows = (pid: string) => {
    const calcs = db.calcs.filter((c) => c.playerId === pid && isLocked(c));
    const items: { at: string; kind: string; tone: string; amount: number; note: string; by: string; voidId?: string; voided?: string }[] = [];
    calcs.forEach((c) => { const sf = Math.max(0, -owed.finalFor(c)); if (sf > 0) items.push({ at: c.weekEnd + "T23:59:59", kind: "Shortfall", tone: "red", amount: sf, note: `Week of ${weekLabel(c.weekStart)}: credits exceeded rakeback`, by: "Auto" }); });
    owed.adjustments.filter((a) => a.player_id === pid).forEach((a) => items.push({ at: a.created_at, kind: "Adjustment", tone: "amber", amount: a.amount, note: a.reason, by: db.admins.find((x) => x.id === a.created_by)?.name ?? "—", voided: a.voided_at ? a.void_reason ?? "" : undefined }));
    owed.events.filter((e) => e.player_id === pid).forEach((e) => items.push({ at: e.created_at, kind: e.kind === "repayment" ? "Repaid" : e.kind === "deduction" ? "Deducted" : "Refunded", tone: e.kind === "refund" ? "violet" : "green", amount: e.amount, note: e.note ?? "", by: db.admins.find((x) => x.id === e.created_by)?.name ?? "—", voidId: e.voided_at ? undefined : e.id, voided: e.voided_at ? e.void_reason ?? "" : undefined }));
    return items.sort((a, b) => b.at.localeCompare(a.at));
  };

  const recRow = rec ? { now: owed.owedNow(rec.pid), refund: owed.refundDue(rec.pid) } : null;
  const max = rec && recRow ? (rec.kind === "repayment" ? recRow.now : recRow.refund) : 0;
  return (
    <>
      <Card title="Owed back by players" sub="Worked out from approved weeks, adjustments, repayments and refunds. A week that ends below zero creates it; repaying, or deducting from a payout, reduces it." pad={false}>
        <Table head={["Player", "Total shortfall", "Repaid / deducted", "Owed now", "Refund due to player", ""]} empty={owed.loaded ? "Nobody owes us anything right now." : "Loading…"}
          rows={rows.map((r) => [<span key="n" className="font-medium">{name(r.id)}</span>, inr(owed.shortfallOf(r.id)), inr(owed.clearedOf(r.id)),
            r.now > 0 ? <strong key="o" className="text-red-600 dark:text-red-400">{inr(r.now)}</strong> : "—",
            r.refund > 0 ? <strong key="f" className="text-orange-600 dark:text-orange-300">{inr(r.refund)}</strong> : "—",
            <span key="a" className="flex gap-1 flex-wrap">
              {staff && r.now > 0 && <button className="btn btn-primary" onClick={() => { setErr(""); setRec({ pid: r.id, kind: "repayment" }); }}>Record repayment</button>}
              {staff && r.refund > 0 && <button className="btn btn-primary" onClick={() => { setErr(""); setRec({ pid: r.id, kind: "refund" }); }}>Record refund paid</button>}
              <button className="btn" onClick={() => setHist(r.id)}>History</button></span>])} />
      </Card>

      {rec && (
        <Overlay title={rec.kind === "repayment" ? `Repayment from ${name(rec.pid)}` : `Refund to ${name(rec.pid)}`} onClose={() => setRec(null)}>
          <p className="text-mute mb-3">{rec.kind === "repayment" ? <>Currently owes <strong className="text-ink">{inr(max)}</strong>.</> : <>We owe them <strong className="text-ink">{inr(max)}</strong> back, because they repaid more than they ended up owing.</>} The amount can't be more than that.</p>
          <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); record(rec.pid, rec.kind, new FormData(e.currentTarget)); }}>
            <Field label={rec.kind === "repayment" ? "Amount received (₹)" : "Amount paid back (₹)"}><input name="amount" type="number" min="0.01" max={max} step="0.01" defaultValue={max} className="input" required /></Field>
            <Field label="Note (optional)"><input name="note" className="input" placeholder="e.g. paid via UPI, ref 1234" /></Field>
            <Field label="Screenshot (optional)"><input name="proof" type="file" accept="image/png,image/jpeg,image/webp" className="input !py-1" /></Field>
            <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={() => setRec(null)}>Cancel</button><button className="btn btn-primary" disabled={busy}>{rec.kind === "repayment" ? "Record repayment" : "Record refund"}</button></div>
            <ErrorText text={err} />
          </form>
        </Overlay>
      )}
      {hist && (
        <Overlay title={`Balance history · ${name(hist)}`} onClose={() => setHist(null)} wide>
          <Table head={["When", "Type", "Amount", "Note", "By", "", ""]} empty="No history."
            rows={histRows(hist).map((e, i) => [e.kind === "Shortfall" ? "Week end" : dt(e.at), <Badge key="k" tone={e.tone}>{e.kind}</Badge>,
              <span key="a" className={e.voided !== undefined ? "line-through text-mute" : "tabular-nums"}>{inr(e.amount)}</span>, e.note || "—", e.by,
              e.voided !== undefined ? <Badge key="v" tone="gray">Voided: {e.voided}</Badge> : role === "admin" && e.voidId ? <button key={i} className="btn btn-danger" onClick={() => { setReason(""); setVoiding(e.voidId!); }}>Void</button> : "", e.voidId ? <DeleteRecord key={"d" + i} table="owed_balances" id={e.voidId} what="entry" onDone={owed.load} /> : ""])} />
          <p className="text-xs text-mute mt-3">Owed now: <strong className="text-ink">{inr(owed.owedNow(hist))}</strong>{owed.refundDue(hist) > 0 && <> · Refund due to player: <strong className="text-ink">{inr(owed.refundDue(hist))}</strong></>}</p>
        </Overlay>
      )}
      {voiding && (
        <Confirm title="Void this entry?" confirm="Void" danger onClose={() => setVoiding(null)}
          body={<><p>The balance is recalculated without it. The record stays visible, struck through.</p><textarea className="input mt-3" rows={2} placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason" /></>}
          onConfirm={() => { if (!reason.trim()) return "A reason is required."; doVoid(voiding); }} />
      )}
    </>
  );
}

/** Take what a player owes out of a positive payout, in one click. */
export function DeductDialog({ owed, target, onClose }: { owed: OwedApi; target: { playerId: string; calcId: string; who: string; final: number; weekStart: string }; onClose: () => void }) {
  const { me, notify, refresh } = useStore();
  const payable = owed.payoutOf(target.final, target.calcId);
  const amount = Math.min(owed.owedNow(target.playerId), payable);
  return (
    <Confirm title={`Deduct what ${target.who} owes?`} confirm={`Deduct ${inr(amount)}`} onClose={onClose}
      body={<><p>{target.who} owes {inr(owed.owedNow(target.playerId))} from earlier weeks. This payout is {inr(payable)}.</p>
        <p className="mt-2">Deducting <strong className="text-ink">{inr(amount)}</strong> leaves <strong className="text-ink">{inr(money(payable - amount))}</strong> to pay and reduces what they owe by the same amount.</p></>}
      onConfirm={() => {
        if (!(amount > 0)) return "Nothing to deduct.";
        (async () => {
          const ins = await supabase!.from("owed_balances").insert({ player_id: target.playerId, kind: "deduction", amount, calc_id: target.calcId, note: `Deducted from the settlement for the week of ${target.weekStart}` }).select("id").single();
          if (ins.error) { notify("Could not deduct: " + ins.error.message); return; }
          await ledger(target.playerId, -amount, "owed_deduction", ins.data.id, LEDGER.deduction.text, me.id);
          notify("Deducted"); await Promise.all([owed.load(), refresh()]);
        })();
      }} />
  );
}
