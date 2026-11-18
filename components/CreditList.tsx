"use client";
import { useState } from "react";
import { Pencil } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useStore } from "@/lib/store";
import { sumMoney } from "@/lib/calc";
import { bizDay, bizDayEnd, inr } from "@/lib/format";
import { PLAYER_GROUPS, type PlayerGroup } from "@/lib/types";
import { Card, ErrorText, Field, Overlay } from "./ui";

const ordinal = (n: number) => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th");
const longDate = (day: string) => { const d = new Date(day + "T00:00:00"); return `${ordinal(d.getDate())} ${d.toLocaleDateString("en-IN", { month: "long" })}, ${d.getFullYear()}`; };

/** Credit list per group as of a business day's close: what each player still owes from credits taken. */
export default function CreditList() {
  const { db, allowed, live, adjustPersonCredit, notify } = useStore();
  type Row = { key: string; name: string; group: string; first: string; owed: number; playerId: string; holderName?: string };
  const [edit, setEdit] = useState<Row | null>(null);
  const [day, setDay] = useState(bizDay());
  const end = bizDayEnd(day);
  // Same rule as Day closing: a credit is cleared once the week it belongs to was settled before the day closed.
  const cleared = (c: { playerId: string; date: string }) => {
    const calc = db.calcs.find((x) => x.playerId === c.playerId && c.date >= x.weekStart && c.date <= x.weekEnd);
    const s = calc && db.settlements.find((x) => x.calcId === calc.id && x.settledAt);
    return !!s && s.settledAt! < end;
  };
  // One row per person per group. A credit to a typed name (agent, in-house, "Club expense") is not a player, so no
  // weekly settlement clears it: it stays pending until an admin deletes it.
  const byKey = new Map<string, Row>();
  for (const c of db.credits.filter((c) => c.status === "approved" && c.date <= day)) {
    const g = c.group ?? "daily";
    const name = c.playerId ? db.players.find((p) => p.id === c.playerId)?.name ?? "Unknown player" : c.holderName ?? "—";
    const key = g + "|" + (c.playerId || "name:" + name.trim().toLowerCase());
    const r = byKey.get(key) ?? { key, name, group: g, first: c.createdAt, owed: 0, playerId: c.playerId, holderName: c.holderName };
    if (c.createdAt < r.first) r.first = c.createdAt;
    if (!(c.playerId && cleared(c))) r.owed = sumMoney([r.owed, c.amount]);
    byKey.set(key, r);
  }
  const rows = [...byKey.values()].sort((a, b) => a.first.localeCompare(b.first));
  const groups = PLAYER_GROUPS.map(([g, label]) => {
    const list = rows.filter((r) => r.group === g);
    return { g, label, list, total: sumMoney(list.map((r) => r.owed)) };
  });
  const total = sumMoney(rows.map((r) => r.owed));
  const title = `Credit list - ${longDate(day)}`;


  return (
    <Card title={title} sub={`Pending credit per person at the close of this day · ${rows.length} people · ${inr(total)} in total`}
      actions={<input type="date" className="input !w-auto" value={day} max={bizDay()} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label="Credit list day" />}>
      {!rows.length ? <p className="text-mute py-6 text-center">No credits given up to this day.</p> : (
        <div className="grid gap-4 md:grid-cols-2">
          {groups.map((x) => (
            <section key={x.g} className="glass-chip rounded-[20px] p-4">
              <div className="flex items-baseline justify-between gap-2 mb-2">
                <h3 className="font-display font-semibold">{x.label}</h3>
                <span className="text-xs text-mute tabular-nums">{x.list.length} · {inr(x.total)}</span>
              </div>
              {x.list.length ? (
                <ol className="space-y-0.5">
                  {x.list.map((r, i) => (
                    <li key={r.key} className="flex items-baseline gap-2 py-1 border-t border-line/40 first:border-0">
                      <span className="w-6 text-right text-mute tabular-nums text-xs">{i + 1}.</span>
                      <span className="flex-1 truncate">{r.name}</span>
                      <span className={`tabular-nums font-semibold ${r.owed > 0 ? "" : "text-mute font-normal"}`}>{inr(r.owed)}</span>
                      {allowed("credits") && <button className="h-7 w-7 grid place-items-center rounded-full text-mute hover:text-ink hover:bg-[rgb(var(--rim)/calc(var(--hi-a)*.4))] self-center" aria-label={`Edit credit for ${r.name}`} title="Edit credit" onClick={() => setEdit(r)}><Pencil size={13} /></button>}
                    </li>))}
                </ol>
              ) : <p className="text-xs text-mute">No credits in this group.</p>}
            </section>
          ))}
        </div>
      )}
      {edit && <EditTotal r={edit} day={day} onClose={() => setEdit(null)} save={async (newTotal, freebie, note) => {
        const diff = Math.round((edit.owed - newTotal) * 100) / 100;
        const res = adjustPersonCredit({ playerId: edit.playerId, holderName: edit.holderName, group: edit.group as PlayerGroup, shown: edit.owed, upToDay: day, newTotal, note: (freebie ? "Difference given as freebie · " : "") + note });
        if (!res.ok) return (res as { error: string }).error;
        // Lowered total, difference given as a freebie: record it as a freebie for this player.
        if (freebie && diff > 0 && edit.playerId && live && supabase) {
          const { error } = await supabase.from("bonuses").insert({ player_id: edit.playerId, kind: "freebie", amount: diff, note: "From credit correction: " + note });
          if (error) return "Credit corrected, but the freebie couldn't be saved: " + error.message;
        }
        notify(`Credit for ${edit.name}: ${inr(edit.owed)} → ${inr(newTotal)}${freebie ? ` · ${inr(diff)} freebie` : ""}`);
        setEdit(null); return "";
      }} />}
    </Card>
  );
}

/** Admin edit of one person's credit total; asks what the difference is (freebie, or a correction with a note). */
function EditTotal({ r, day, onClose, save }: { r: { name: string; owed: number; playerId: string }; day: string; onClose: () => void; save: (newTotal: number, freebie: boolean, note: string) => Promise<string> }) {
  // Add (+) makes the player owe more; Subtract (−) makes them owe less. Only the difference is typed.
  const [dir, setDir] = useState<"add" | "sub">("sub");
  const [v, setV] = useState(""); const [kind, setKind] = useState<"freebie" | "note">("note");
  const [note, setNote] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const amt = Math.round((Number(v) || 0) * 100) / 100;
  const tooMuch = dir === "sub" && amt > r.owed;
  const result = Math.round((dir === "add" ? r.owed + amt : r.owed - amt) * 100) / 100;
  const canFreebie = dir === "sub" && !!r.playerId;
  const freebie = canFreebie && kind === "freebie";
  const ok = amt > 0 && !tooMuch && !!note.trim();
  const tab = (d: "add" | "sub", label: string, hint: string) => (
    <button type="button" role="radio" aria-checked={dir === d} onClick={() => setDir(d)}
      className={`rounded-2xl px-4 py-3 text-left transition-colors ${dir === d ? (d === "add" ? "bg-orange-500/15 ring-2 ring-orange-500/60" : "bg-emerald-500/15 ring-2 ring-emerald-500/60") : "glass-chip"}`}>
      <b className="block text-[15px]">{label}</b><span className="text-xs text-mute">{hint}</span></button>);
  return (
    <Overlay title={`Edit credit · ${r.name}`} onClose={onClose}>
      <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if (!ok) return; setBusy(true); setErr(await save(result, freebie, note)); setBusy(false); }}>
        <div className="flex items-baseline justify-between"><span className="text-mute">Credit now</span><b className="font-display text-[20px] tabular-nums">{inr(r.owed)}</b></div>
        <div role="radiogroup" aria-label="Add or subtract" className="grid grid-cols-2 gap-2">
          {tab("add", "+ Add to credit", "Player owes more")}
          {tab("sub", "− Subtract from credit", "Player owes less")}
        </div>
        <Field label={dir === "add" ? "Amount to add (₹)" : "Amount to subtract (₹)"}><input className="input" type="number" inputMode="decimal" min="0.01" step="0.01" value={v} onChange={(e) => setV(e.target.value)} required autoFocus placeholder="e.g. 988" /></Field>
        {amt > 0 && (tooMuch
          ? <p className="text-[14px] text-red-600 dark:text-red-400">You can subtract at most {inr(r.owed)}.</p>
          : <p className="text-[15px] tabular-nums">{inr(r.owed)} {dir === "add" ? "+" : "−"} {inr(amt)} = <b className="font-display text-[18px]">{inr(result)}</b></p>)}
        {canFreebie && amt > 0 && !tooMuch && (
          <div role="radiogroup" aria-label="What is the difference" className="grid gap-2">
            <p className="text-[14px]">What is the {inr(amt)}?</p>
            <label className={`glass-chip rounded-2xl px-4 py-3 flex items-start gap-3 cursor-pointer ${kind === "freebie" ? "ring-2 ring-brand" : ""}`}>
              <input type="radio" name="kind" className="mt-1 accent-[rgb(var(--brand))]" checked={kind === "freebie"} onChange={() => setKind("freebie")} />
              <span><b>Give as freebie</b><span className="block text-xs text-mute">{inr(amt)} is recorded as a freebie for {r.name} (Freebies &amp; bonuses).</span></span></label>
            <label className={`glass-chip rounded-2xl px-4 py-3 flex items-start gap-3 cursor-pointer ${!freebie ? "ring-2 ring-brand" : ""}`}>
              <input type="radio" name="kind" className="mt-1 accent-[rgb(var(--brand))]" checked={!freebie} onChange={() => setKind("note")} />
              <span><b>Just a correction</b><span className="block text-xs text-mute">Fix the amount and explain why in the note.</span></span></label>
          </div>)}
        <Field label={freebie ? "Reason (why the freebie)" : "Reason (required)"}><input className="input" value={note} onChange={(e) => setNote(e.target.value)} required placeholder={freebie ? "e.g. loyalty freebie" : dir === "add" ? "e.g. credit given but not entered" : "e.g. team entered the wrong amount"} /></Field>
        <p className="text-xs text-mute">Applied to {r.name}&apos;s credits up to {day}. Logged in the audit log and All Transactions; settlement and totals update.</p>
        <ErrorText text={err} />
        <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy || !ok}>{busy ? "Saving…" : dir === "add" ? `Add ${amt > 0 ? inr(amt) : ""}` : `Subtract ${amt > 0 ? inr(amt) : ""}`}</button></div>
      </form>
    </Overlay>
  );
}
