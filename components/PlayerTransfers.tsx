"use client";
import { useCallback, useEffect, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Check, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import { dt, inr } from "@/lib/format";
import { Card, ErrorText, Field, Overlay } from "./ui";

type In = { id: string; amount: number; from: string | null; ref: string | null; at: string; status: "pending" | "confirmed" | "disputed" | null; auto?: boolean };
type Out = { id: string; amount: number; ref: string | null; at: string; status: In["status"] };
const STATUS: Record<string, [string, string]> = {
  pending: ["Waiting for confirmation", "bg-orange-500/15 text-orange-700 dark:text-orange-300"],
  confirmed: ["Confirmed", "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"],
  disputed: ["Not received: the team will contact you", "bg-red-500/15 text-red-700 dark:text-red-300"],
};
const Pill = ({ s }: { s: In["status"] }) => s ? <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS[s][1]}`}>{s === "disputed" ? "Not received" : STATUS[s][0]}</span> : null;

/** Player screen: money paid straight to/from another player. The payer records it, the receiver confirms it. */
export default function PlayerTransfers() {
  const { live, notify } = useStore();
  const [data, setData] = useState<{ incoming: In[]; outgoing: Out[] }>({ incoming: [], outgoing: [] });
  const [paying, setPaying] = useState(false); const [no, setNo] = useState<In | null>(null);
  const [f, setF] = useState({ upi: "", amount: "", ref: "" }); const [note, setNote] = useState("");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!live || !supabase) return;
    const { data: d } = await supabase.rpc("my_transfers");
    if (d) setData(d as { incoming: In[]; outgoing: Out[] });
  }, [live]);
  // Players can't receive live database events for these rows, so check on focus and every 30 seconds.
  useEffect(() => {
    load(); const t = setInterval(() => { if (!document.hidden) load(); }, 30000);
    window.addEventListener("focus", load);
    return () => { clearInterval(t); window.removeEventListener("focus", load); };
  }, [load]);

  const answer = async (t: In, received: boolean, why = "") => {
    setBusy(true); setErr("");
    const { error } = await supabase!.rpc("confirm_transfer", { p_id: t.id, p_received: received, p_note: why });
    setBusy(false);
    if (error) { setErr(error.message); return false; }
    notify(received ? "Thanks, confirmed" : "Reported. The team will look into it"); load(); return true;
  };
  const record = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    const { error } = await supabase!.rpc("record_player_transfer", { p_upi: f.upi, p_amount: Number(f.amount), p_ref: f.ref });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    setPaying(false); setF({ upi: "", amount: "", ref: "" }); notify("Recorded. The other player will confirm it"); load();
  };

  const pending = data.incoming.filter((t) => t.status === "pending");
  const history = [...data.incoming.filter((t) => t.status !== "pending").map((t) => ({ ...t, dir: "in" as const })), ...data.outgoing.map((t) => ({ ...t, from: null, dir: "out" as const }))]
    .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8);

  return (
    <Card title="Payments between players" sub="Paid another player directly, or received money from one? Record and confirm it here."
      actions={<button className="btn" onClick={() => { setErr(""); setPaying(true); }} disabled={!live}><ArrowUpRight size={14} aria-hidden />I paid a player</button>}>
      {!live && <p className="text-mute">Demo copy: this works on the live site.</p>}
      {pending.map((t) => (
        <div key={t.id} className="rounded-2xl p-4 mb-3 ring-1 ring-orange-500/40 bg-orange-500/[.06]">
          <div className="flex items-start gap-3">
            <ArrowDownLeft size={18} className="text-orange-600 dark:text-orange-300 mt-0.5 shrink-0" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-[15px]">Did you receive <b>{inr(t.amount)}</b> from <b>{t.from ?? "another player"}</b>?</p>
              <p className="text-xs text-mute mt-0.5">{dt(t.at)}{t.ref ? ` · UTR ${t.ref}` : ""}</p>
              <p className="text-xs text-mute mt-1">No reply within 24 hours counts as received ({Math.max(1, Math.ceil((864e5 - (Date.now() - new Date(t.at).getTime())) / 36e5))}h left).</p>
              <div className="flex flex-wrap gap-2 mt-3">
                <button className="btn btn-primary !bg-emerald-600 !border-emerald-600 !text-white" disabled={busy} onClick={() => answer(t, true)}><Check size={15} aria-hidden />Yes, received</button>
                <button className="btn btn-danger" disabled={busy} onClick={() => { setNote(""); setErr(""); setNo(t); }}><X size={15} aria-hidden />No, not received</button>
              </div>
            </div>
          </div>
        </div>
      ))}
      {history.length > 0 ? (
        <ul className="divide-y divide-line/50">
          {history.map((t) => (
            <li key={t.id + t.dir} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
              {t.dir === "in" ? <ArrowDownLeft size={15} className="text-mute" aria-hidden /> : <ArrowUpRight size={15} className="text-mute" aria-hidden />}
              <span className="font-semibold tabular-nums">{inr(t.amount)}</span>
              <span className="text-mute text-[13px] flex-1 min-w-0 truncate">{t.dir === "in" ? `from ${t.from ?? "a player"}` : "you paid"} · {dt(t.at)}</span>
              {"auto" in t && t.auto ? <span className="inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">Confirmed (no reply)</span> : <Pill s={t.status} />}
            </li>))}
        </ul>
      ) : !pending.length && live ? <p className="text-mute text-[13px]">Nothing yet.</p> : null}
      {!no && !paying && <ErrorText text={err} />}

      {paying && (
        <Overlay title="I paid another player" onClose={() => setPaying(false)}>
          <form onSubmit={record} className="grid gap-3">
            <p className="text-mute text-[13px]">Enter the UPI ID you paid (the one the team gave you). The other player will be asked to confirm they received it.</p>
            <Field label="UPI ID you paid"><input className="input font-mono" value={f.upi} onChange={(e) => setF({ ...f, upi: e.target.value })} required placeholder="name@bank" autoCapitalize="none" /></Field>
            <Field label="Amount (₹)"><input className="input" type="number" inputMode="decimal" min="1" step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} required /></Field>
            <Field label="UTR / reference (from your payment app)"><input className="input font-mono" value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value.replace(/\s/g, "") })} maxLength={40} placeholder="12-digit number" /></Field>
            <ErrorText text={err} />
            <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={() => setPaying(false)}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Record payment"}</button></div>
          </form>
        </Overlay>
      )}
      {no && (
        <Overlay title="Not received?" onClose={() => setNo(null)}>
          <form onSubmit={async (e) => { e.preventDefault(); if (await answer(no, false, note)) setNo(null); }} className="grid gap-3">
            <p className="text-[14px]"><b>{no.from ?? "A player"}</b> says they sent you <b>{inr(no.amount)}</b>. Tell the team what happened.</p>
            <Field label="What happened?"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} required placeholder="Write what happened" autoFocus /></Field>
            <ErrorText text={err} />
            <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={() => setNo(null)}>Cancel</button><button className="btn btn-danger" disabled={busy || !note.trim()}>Report not received</button></div>
          </form>
        </Overlay>
      )}
    </Card>
  );
}
