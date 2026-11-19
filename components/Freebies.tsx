"use client";
import { useCallback, useEffect, useState } from "react";
import { Gift, Percent, Sparkles } from "lucide-react";
import { Badge, Card, Confirm, Empty, ErrorText, Field, Overlay, Stat, Table, useOnDataChange } from "./ui";
import { useStore } from "@/lib/store";
import { DeleteRecord } from "@/components/DeleteRecord";
import { sumMoney } from "@/lib/calc";
import { supabase } from "@/lib/supabase";
import { bizDay, dt, inr, abc } from "@/lib/format";

type Kind = "rakeback" | "freebie" | "other";
interface Bonus { id: string; player_id: string; kind: Kind; amount: number; note: string | null; given_by: string | null; given_at: string; voided_at: string | null; void_reason: string | null }
const TONE = { rakeback: "violet", freebie: "green", other: "gray" } as const;
const NAME: Record<Kind, string> = { rakeback: "Rakeback", freebie: "Freebie", other: "Bonus" };

/** Issue rakeback, freebies and bonuses, and see one business day's records (12 PM to 6 AM IST). Entries are never edited; an admin voids a mistake. */
export function Freebies() {
  const { db, live, allowed, role, notify } = useStore();
  const [rows, setRows] = useState<Bonus[]>([]);
  const [day, setDay] = useState(bizDay()); const [player, setPlayer] = useState("all");
  const minDay = new Date(new Date(bizDay() + "T12:00:00Z").getTime() - 13 * 864e5).toISOString().slice(0, 10);
  const [issuing, setIssuing] = useState<Kind | null>(null); const [voiding, setVoiding] = useState<Bonus | null>(null); const [reason, setReason] = useState("");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    if (!supabase) return;
    const { data, error } = await supabase.from("bonuses").select("*").order("given_at", { ascending: false }).limit(2000);
    if (error) setErr(error.message); else setRows((data ?? []).map((b) => ({ ...b, amount: Number(b.amount) })) as Bonus[]);
    setLoaded(true);
  }, []);
  useEffect(() => { load(); }, [load]);
  useOnDataChange(load);

  if (!live) return <Card title="Rakeback & freebies"><Empty text="Available once the app is connected to Supabase." /></Card>;
  if (!allowed("support")) return null;

  const ofDay = rows.filter((b) => bizDay(b.given_at) === day);
  const valid = ofDay.filter((b) => !b.voided_at);
  const sum = (k?: Kind) => sumMoney(valid.filter((b) => !k || b.kind === k).map((b) => b.amount));
  const name = (id: string) => db.players.find((p) => p.id === id)?.name ?? "—";
  const shown = ofDay.filter((b) => player === "all" || b.player_id === player);
  const isToday = day === bizDay();

  const add = async (f: FormData) => {
    setBusy(true); setErr("");
    const { error } = await supabase!.from("bonuses").insert({ player_id: String(f.get("player")), kind: issuing, amount: Number(f.get("amount")), note: String(f.get("note") || "").trim() || null });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    notify(`${NAME[issuing!]} issued`); setIssuing(null); setDay(bizDay()); await load();
  };
  const doVoid = async (b: Bonus) => {
    const { error } = await supabase!.from("bonuses").update({ voided_at: new Date().toISOString(), void_reason: reason.trim() }).eq("id", b.id);
    if (error) setErr(error.message); else { setReason(""); notify("Voided"); await load(); }
  };
  const issue = (k: Kind, Icon: typeof Gift, primary?: boolean) => (
    <button className={`btn ${primary ? "btn-primary" : ""}`} onClick={() => { setErr(""); setIssuing(k); }}><Icon size={14} aria-hidden />Issue {NAME[k].toLowerCase()}</button>);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        {issue("rakeback", Percent, true)}{issue("freebie", Gift)}{issue("other", Sparkles)}
        {/* Last 2 weeks only (today + 13 days back). */}
        <input type="date" className="input !w-auto ml-auto" value={day} min={minDay} max={bizDay()} onChange={(e) => { const v = e.target.value; if (v && v >= minDay && v <= bizDay()) setDay(v); }} aria-label="Business day" />
      </div>
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4 mb-4">
        <Stat label="Rakeback" value={inr(sum("rakeback"))} hint={isToday ? "Given today" : "Given this day"} />
        <Stat label="Freebies" value={inr(sum("freebie"))} hint={isToday ? "Given today" : "Given this day"} />
        <Stat label="Bonuses" value={inr(sum("other"))} hint={isToday ? "Given today" : "Given this day"} />
        <Stat label="Total" value={inr(sum())} hint="All three together" />
      </div>
      <Card title={isToday ? "Given today" : `Given on ${new Date(day + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}`}
        sub="Business day 12 PM to 6 AM. Entries can't be edited; an admin can void a mistake." pad={false}
        actions={<select className="input !w-auto" value={player} onChange={(e) => setPlayer(e.target.value)} aria-label="Player"><option value="all">All players</option>{abc(db.players).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}>
        <ErrorText text={err} />
        <Table head={["Time", "Player", "Type", "Amount", "Note", "Given by", "", ""]} empty={loaded ? "Nothing given on this day." : "Loading…"}
          rows={shown.map((b) => [dt(b.given_at), <span key="p" className="font-medium">{name(b.player_id)}</span>, <Badge key="k" tone={TONE[b.kind]}>{NAME[b.kind]}</Badge>,
            <span key="a" className={b.voided_at ? "line-through text-mute" : "tabular-nums"}>{inr(b.amount)}</span>, b.note || "—", db.admins.find((a) => a.id === b.given_by)?.name ?? "—",
            b.voided_at ? <Badge key="v" tone="gray">Voided: {b.void_reason}</Badge> : role === "admin" ? <button key="v" className="btn btn-danger" onClick={() => { setReason(""); setVoiding(b); }}>Void</button> : "", <DeleteRecord key="x" table="bonuses" id={b.id} what="entry" onDone={load} />])} />
      </Card>
      {issuing && (
        <Overlay title={`Issue ${NAME[issuing].toLowerCase()}`} onClose={() => setIssuing(null)}>
          <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); add(new FormData(e.currentTarget)); }}>
            <Field label="Player"><select name="player" className="input" required>{abc(db.players.filter((p) => !p.deletedAt)).map((p) => <option key={p.id} value={p.id}>{p.name} · {p.code}</option>)}</select></Field>
            <Field label="Amount (₹)"><input name="amount" type="number" inputMode="decimal" min="1" step="0.01" className="input" required autoFocus placeholder="Enter amount" /></Field>
            <Field label="Note"><input name="note" className="input" placeholder="Optional" /></Field>
            <ErrorText text={err} />
            <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={() => setIssuing(null)}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : `Issue ${NAME[issuing].toLowerCase()}`}</button></div>
          </form>
        </Overlay>
      )}
      {voiding && (
        <Confirm title="Void this entry?" confirm="Void entry" danger onClose={() => setVoiding(null)}
          body={<><p>{NAME[voiding.kind]} of {inr(voiding.amount)} for {name(voiding.player_id)} will be struck through and no longer counted.</p><textarea className="input mt-3" rows={2} placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason" /></>}
          onConfirm={() => { if (!reason.trim()) return "A reason is required."; doVoid(voiding); }} />
      )}
    </>
  );
}
