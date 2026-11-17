"use client";
import { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { Badge, Card, Confirm, Empty, ErrorText, Field, Overlay, Stat, Table, useOnDataChange } from "./ui";
import { useStore } from "@/lib/store";
import { DeleteRecord } from "@/components/DeleteRecord";
import { sumMoney } from "@/lib/calc";
import { supabase } from "@/lib/supabase";
import { bizDay, dt, inr, label, abc } from "@/lib/format";

interface Bonus { id: string; player_id: string; kind: "rakeback" | "freebie" | "other"; amount: number; note: string | null; given_by: string | null; given_at: string; voided_at: string | null; void_reason: string | null }
const TONE = { rakeback: "violet", freebie: "green", other: "gray" } as const;

/** Rakeback / freebie / bonus log. Entries are never edited; an admin voids a mistake with a reason. */
export function Freebies() {
  const { db, live, allowed, role, notify } = useStore();
  const [rows, setRows] = useState<Bonus[]>([]);
  const [kind, setKind] = useState("all"); const [player, setPlayer] = useState("all");
  const [adding, setAdding] = useState(false); const [voiding, setVoiding] = useState<Bonus | null>(null); const [reason, setReason] = useState("");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    if (!supabase) return;
    const { data, error } = await supabase.from("bonuses").select("*").order("given_at", { ascending: false }).limit(1000);
    if (error) setErr(error.message); else setRows((data ?? []).map((b) => ({ ...b, amount: Number(b.amount) })) as Bonus[]);
    setLoaded(true);
  }, []);
  useEffect(() => { load(); }, [load]);
  useOnDataChange(load);

  if (!live) return <Card title="Freebies & bonuses"><Empty text="Available once the app is connected to Supabase." /></Card>;
  if (!allowed("support")) return null;

  const valid = rows.filter((b) => !b.voided_at);
  const sum = (k?: string) => sumMoney(valid.filter((b) => !k || b.kind === k).map((b) => b.amount));
  const istDay = (iso: string) => bizDay(iso); // panel day = 12 PM to 6 AM IST
  const today = bizDay();
  const todayTotal = sumMoney(valid.filter((b) => istDay(b.given_at) === today).map((b) => b.amount));
  const name = (id: string) => db.players.find((p) => p.id === id)?.name ?? "—";
  const shown = rows.filter((b) => (kind === "all" || b.kind === kind) && (player === "all" || b.player_id === player));

  const add = async (f: FormData) => {
    setBusy(true); setErr("");
    const { error } = await supabase!.from("bonuses").insert({ player_id: String(f.get("player")), kind: String(f.get("kind")), amount: Number(f.get("amount")), note: String(f.get("note") || "").trim() || null });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    setAdding(false); notify("Recorded"); await load();
  };
  const doVoid = async (b: Bonus) => {
    const { error } = await supabase!.from("bonuses").update({ voided_at: new Date().toISOString(), void_reason: reason.trim() }).eq("id", b.id);
    if (error) setErr(error.message); else { setReason(""); notify("Voided"); await load(); }
  };

  return (
    <>
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4 mb-4">
        <Stat label="Given today" value={inr(todayTotal)} hint="Bonuses given today" />
        <Stat label="Rakeback given (all time)" value={inr(sum("rakeback"))} hint="Rakeback paid as a bonus" />
        <Stat label="Freebies (all time)" value={inr(sum("freebie"))} hint="Free chips given" />
        <Stat label="Other (all time)" value={inr(sum("other"))} hint="Other bonuses given" />
      </div>
      <Card title="Freebies & bonuses given" sub="Record each one when it is given. Entries can't be edited; an admin can void a mistake." pad={false}
        actions={<button className="btn btn-primary" onClick={() => { setErr(""); setAdding(true); }}><Plus size={14} />Record bonus</button>}>
        <div className="flex flex-wrap gap-2 p-3">
          <select className="input !w-auto" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Type"><option value="all">All types</option><option value="rakeback">Rakeback</option><option value="freebie">Freebie</option><option value="other">Other</option></select>
          <select className="input !w-auto" value={player} onChange={(e) => setPlayer(e.target.value)} aria-label="Player"><option value="all">All players</option>{abc(db.players).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        </div>
        <ErrorText text={err} />
        <Table head={["When", "Player", "Type", "Amount", "Note", "Given by", "", ""]} empty={loaded ? "Nothing recorded yet." : "Loading…"}
          rows={shown.map((b) => [dt(b.given_at), <span key="p" className="font-medium">{name(b.player_id)}</span>, <Badge key="k" tone={TONE[b.kind]}>{label(b.kind)}</Badge>,
            <span key="a" className={b.voided_at ? "line-through text-mute" : "tabular-nums"}>{inr(b.amount)}</span>, b.note || "—", db.admins.find((a) => a.id === b.given_by)?.name ?? "—",
            b.voided_at ? <Badge key="v" tone="gray">Voided: {b.void_reason}</Badge> : role === "admin" ? <button key="v" className="btn btn-danger" onClick={() => { setReason(""); setVoiding(b); }}>Void</button> : "", <DeleteRecord key="x" table="bonuses" id={b.id} what="entry" onDone={load} />])} />
      </Card>
      {adding && (
        <Overlay title="Record rakeback / freebie" onClose={() => setAdding(false)}>
          <form className="grid grid-cols-2 gap-3" onSubmit={(e) => { e.preventDefault(); add(new FormData(e.currentTarget)); }}>
            <Field label="Player" span><select name="player" className="input" required>{abc(db.players).map((p) => <option key={p.id} value={p.id}>{p.name} · {p.code}</option>)}</select></Field>
            <Field label="Type"><select name="kind" className="input"><option value="freebie">Freebie</option><option value="rakeback">Rakeback</option><option value="other">Other</option></select></Field>
            <Field label="Amount (₹)"><input name="amount" type="number" min="1" step="0.01" className="input" required /></Field>
            <Field label="Note" span><input name="note" className="input" placeholder="Optional" /></Field>
            <div className="col-span-2 flex justify-end gap-2"><button type="button" className="btn" onClick={() => setAdding(false)}>Cancel</button><button className="btn btn-primary" disabled={busy}>Record</button></div>
            <div className="col-span-2"><ErrorText text={err} /></div>
          </form>
        </Overlay>
      )}
      {voiding && (
        <Confirm title="Void this entry?" confirm="Void entry" danger onClose={() => setVoiding(null)}
          body={<><p>{label(voiding.kind)} of {inr(voiding.amount)} for {name(voiding.player_id)} will be struck through and no longer counted.</p><textarea className="input mt-3" rows={2} placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason" /></>}
          onConfirm={() => { if (!reason.trim()) return "A reason is required."; doVoid(voiding); }} />
      )}
    </>
  );
}
