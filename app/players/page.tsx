"use client";
import { useEffect, useMemo, useState } from "react";
import { Plus, Search } from "lucide-react";
import { Card, ErrorText, Field, Overlay, PageHeader, Status, Table, useAct } from "@/components/ui";
import { PlayerDrawer } from "@/components/PlayerDrawer";
import { PlayerRequests } from "@/components/PlayerRequests";
import { currentWeek } from "@/components/WeekPicker";
import { useStore } from "@/lib/store";
import { sumMoney } from "@/lib/calc";
import { addDays, ago, inr } from "@/lib/format";
import { useOwedCtx } from "@/components/OwedProvider";
import { PLAYER_GROUPS, type PlayerGroup } from "@/lib/types";

export default function Players() {
  const { db, allowed, addPlayer, role } = useStore();
  const owed = useOwedCtx();
  const { err, run, setErr } = useAct();
  const [q, setQ] = useState(""); const [status, setStatus] = useState("all"); const [pct, setPct] = useState("all");
  const [flag, setFlag] = useState("all");
  const [open, setOpen] = useState<string | null>(null);
  // Opened from the Ctrl+K palette: /players?open=<id>, or an event when already on this page.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("open"); if (id) setOpen(id);
    const h = (e: Event) => setOpen((e as CustomEvent<string>).detail);
    window.addEventListener("open-player", h); return () => window.removeEventListener("open-player", h);
  }, []);
  const [adding, setAdding] = useState(false);
  const wk = currentWeek();

  const rows = useMemo(() => db.players.filter((p) => !p.deletedAt).map((p) => {
    const rake = db.rake.find((r) => r.playerId === p.id && r.weekStart === wk)?.rake ?? 0;
    const credit = sumMoney(db.credits.filter((c) => c.playerId === p.id && c.status === "approved" && c.date >= wk && c.date <= addDays(wk, 6)).map((c) => c.amount));
    const pendingPay = db.payments.some((x) => x.playerId === p.id && ["pending", "under_review", "mismatch", "duplicate"].includes(x.status));
    const last = [...db.payments.filter((x) => x.playerId === p.id).map((x) => x.createdAt), ...db.credits.filter((c) => c.playerId === p.id).map((c) => c.createdAt), p.createdAt].sort().pop()!;
    const calc = db.calcs.find((c) => c.playerId === p.id && c.weekStart === wk);
    return { p, rake, credit, pendingPay, last, calc };
  }).filter(({ p, credit, pendingPay, calc }) =>
    [p.name, p.instagram, p.code, p.phone, p.clubggId].join(" ").toLowerCase().includes(q.toLowerCase()) &&
    (status === "all" || p.status === status) &&
    (pct === "all" || (pct === "lt35" ? p.rakebackPct < 35 : pct === "35-45" ? p.rakebackPct >= 35 && p.rakebackPct <= 45 : p.rakebackPct > 45)) &&
    (flag === "all" || (flag === "pay" && pendingPay) || (flag === "credit" && credit > 0) || (flag === "unsettled" && (!calc || calc.status !== "settled")) || (flag === "settled" && calc?.status === "settled"))
  ), [db, q, status, pct, flag, wk]);

  const submit = (f: HTMLFormElement) => {
    const g = (n: string) => String(new FormData(f).get(n) ?? "").trim();
    run(addPlayer({ code: g("code").toUpperCase(), name: g("name"), instagram: g("ig").replace(/^@/, ""), phone: g("phone"), clubggId: g("clubgg"), rakebackPct: Number(g("pct")), status: "active", notes: g("notes"), ...(g("group") && g("group") !== "daily" ? { group: g("group") as PlayerGroup } : {}) }),
      "Player added", () => setAdding(false));
  };

  return (
    <>
      <PageHeader title="Players" desc="Onboarded players, their ClubGG names and individual rakeback rates." actions={allowed("manage_players") && <button className="btn btn-primary" onClick={() => { setErr(""); setAdding(true); }}><Plus size={14} />Add player</button>} />
      <PlayerRequests />
      <Card pad={false}>
        <div className="flex flex-wrap gap-2 p-3">
          <div className="relative flex-1 min-w-[200px]"><Search size={14} className="absolute left-2.5 top-2.5 text-mute" /><input className="input !pl-8" placeholder="Search name, Instagram, phone, ClubGG Name" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search players" /></div>
          <select className="input !w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
          <select className="input !w-auto" value={pct} onChange={(e) => setPct(e.target.value)} aria-label="Rakeback %"><option value="all">Any rakeback %</option><option value="lt35">Under 35%</option><option value="35-45">35–45%</option><option value="gt45">Over 45%</option></select>
          <select className="input !w-auto" value={flag} onChange={(e) => setFlag(e.target.value)} aria-label="Quick filter"><option value="all">All players</option><option value="pay">Has pending payment</option><option value="credit">Has pending credit</option><option value="unsettled">Not settled this week</option><option value="settled">Settled this week</option></select>
        </div>
        <Table head={["Player ID", "Player", "Instagram", "Phone", "ClubGG Name", "Rakeback %", "Status", "Week rake", "Credit", "Owes us", "Last activity", ""]}
          empty="No players match these filters."
          rows={rows.map(({ p, rake, credit, last }) => [
            <span key="i" className="font-mono">{p.code}</span>, <button key="n" className="font-medium hover:text-brand text-left" onClick={() => setOpen(p.id)}>{p.name}</button>, "@" + p.instagram, p.phone || "—", p.clubggId || "—",
            p.rakebackPct + "%", <Status key="s" s={p.status} />, inr(rake), credit ? inr(credit) : "—", owed.owedNow(p.id) > 0 ? <strong key="ow" className="text-red-600 dark:text-red-400">{inr(owed.owedNow(p.id))}</strong> : "—", ago(last), <button key="o" className="btn" onClick={() => setOpen(p.id)}>Open</button>])} />
      </Card>
      {open && <PlayerDrawer id={open} onClose={() => setOpen(null)} />}
      {adding && (
        <Overlay title="Add player" onClose={() => setAdding(false)} wide>
          <form onSubmit={(e) => { e.preventDefault(); submit(e.currentTarget); }} className="grid grid-cols-2 gap-3">
            <Field label="Player ID"><input name="code" className="input" required placeholder={`P-${1001 + db.players.length}`} defaultValue={`P-${1001 + db.players.length}`} /></Field>
            <Field label="Full name"><input name="name" className="input" required /></Field>
            <Field label="Instagram username"><input name="ig" className="input" required /></Field>
            <Field label="Phone"><input name="phone" className="input" type="tel" /></Field>
            <Field label="ClubGG Name"><input name="clubgg" className="input" /></Field>
            <Field label="Rakeback %"><input name="pct" className="input" type="number" min={0} max={100} step="0.5" required defaultValue={db.settings.defaultRakeback} readOnly={role !== "admin"} title={role !== "admin" ? "Only an admin can set a different rate" : ""} /></Field>
            <Field label="Group (credit list)"><select name="group" className="input" defaultValue="daily">{PLAYER_GROUPS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
            <Field label="Notes" span><textarea name="notes" className="input" rows={2} /></Field>
            <div className="col-span-2 flex justify-end gap-2"><button type="button" className="btn" onClick={() => setAdding(false)}>Cancel</button><button className="btn btn-primary">Save player</button></div>
            <div className="col-span-2"><ErrorText text={err} /></div>
          </form>
        </Overlay>
      )}
    </>
  );
}
