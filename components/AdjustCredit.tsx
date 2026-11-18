"use client";
import { useState } from "react";
import { Pencil } from "lucide-react";
import { useStore } from "@/lib/store";
import { inr } from "@/lib/format";
import type { Credit } from "@/lib/types";
import { ErrorText, Field, Overlay } from "./ui";

/** Admin-only: correct a credit's amount (team entered too much or too little). Old → new and the reason are logged. */
export default function AdjustCredit({ c, who }: { c: Credit; who: string }) {
  const { role, adjustCredit, notify } = useStore();
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(""); const [reason, setReason] = useState(""); const [err, setErr] = useState("");
  if (role !== "admin") return null;
  const amt = Number(v); const diff = v ? Math.round((amt - c.amount) * 100) / 100 : 0;
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const r = adjustCredit(c.id, amt, reason);
    if (!r.ok) { setErr((r as { error: string }).error); return; }
    notify(`Credit adjusted: ${inr(c.amount)} → ${inr(amt)}`); setOpen(false);
  };
  return (<>
    <button className="btn !px-2" aria-label={`Adjust credit for ${who}`} title="Adjust amount" onClick={() => { setV(String(c.amount)); setReason(""); setErr(""); setOpen(true); }}><Pencil size={14} /></button>
    {open && (
      <Overlay title={`Adjust credit · ${who}`} onClose={() => setOpen(false)}>
        <form onSubmit={save} className="grid gap-4">
          <div className="flex items-baseline justify-between"><span className="text-mute">Current amount</span><b className="font-display text-[20px] tabular-nums">{inr(c.amount)}</b></div>
          <Field label="Correct amount (₹)"><input className="input" type="number" inputMode="decimal" min="1" step="0.01" value={v} onChange={(e) => setV(e.target.value)} required autoFocus /></Field>
          {diff !== 0 && Number.isFinite(diff) && amt > 0 && (
            <p className={`text-[14px] font-semibold tabular-nums ${diff < 0 ? "text-emerald-600 dark:text-emerald-400" : "text-orange-600 dark:text-orange-300"}`}>
              {diff < 0 ? `${inr(Math.abs(diff))} less credit` : `${inr(diff)} more credit`} ({inr(c.amount)} → {inr(amt)})</p>)}
          <Field label="Reason"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} required placeholder="e.g. team entered ₹2,000 instead of ₹1,500" /></Field>
          <p className="text-xs text-mute">Saved in the audit log and All Transactions. This week&apos;s settlement updates automatically. To remove a credit completely, use the bin instead.</p>
          <ErrorText text={err} />
          <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button><button className="btn btn-primary" disabled={!amt || diff === 0 || !reason.trim()}>Save adjustment</button></div>
        </form>
      </Overlay>
    )}
  </>);
}
