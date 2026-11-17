"use client";
import { useState } from "react";
import { Card, Confirm, ErrorText, Overlay, Status, Table, useAct } from "./ui";
import { useStore } from "@/lib/store";
import { sumMoney } from "@/lib/calc";
import { d, dt, inr, label, weekLabel } from "@/lib/format";
import { PaymentDrawer } from "./PaymentDrawer";
import { PlayerDetailsForm } from "./PlayerDetailsForm";
import { supabase } from "@/lib/supabase";
import { useOwedCtx } from "@/components/OwedProvider";

export function PlayerDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { db, live, updatePlayer, allowed, refresh, role, notify } = useStore();
  const owed = useOwedCtx();
  const [loginEmail, setLoginEmail] = useState("");
  const { err, run } = useAct();
  const [pay, setPay] = useState<string | null>(null);
  const [edit, setEdit] = useState(false);
  const [editInfo, setEditInfo] = useState(false);
  const [pct, setPct] = useState("");
  const [reason, setReason] = useState("");
  const [del, setDel] = useState(false);
  const p = db.players.find((x) => x.id === id);
  if (!p) return null;

  const payments = db.payments.filter((x) => x.playerId === id);
  const credits = db.credits.filter((x) => x.playerId === id);
  const rake = db.rake.filter((x) => x.playerId === id).sort((a, b) => b.weekStart.localeCompare(a.weekStart));
  const calcs = db.calcs.filter((x) => x.playerId === id).sort((a, b) => b.weekStart.localeCompare(a.weekStart));
  const deposits = sumMoney(payments.filter((x) => x.status === "verified").map((x) => x.amount));
  const cur = calcs[0];
  const settled = sumMoney(calcs.filter((c) => c.status === "settled").map((c) => owed.payoutOf(owed.finalFor(c), c.id)));
  const taken = sumMoney(credits.filter((c) => c.status === "approved").map((c) => c.amount));

  const timeline = [
    ...payments.map((x) => ({ at: x.createdAt, t: `Payment ${x.code} ${inr(x.amount)} · ${label(x.status)}` })),
    ...credits.map((x) => ({ at: x.createdAt, t: `Credit ${inr(x.amount)} · ${x.reason}` })),
    ...calcs.map((x) => ({ at: x.calculatedAt, t: `Rakeback calculated for ${weekLabel(x.weekStart)} · ${label(x.status)}` })),
    ...db.ledger.filter((l) => l.playerId === id && l.type === "settlement").map((l) => ({ at: l.at, t: `Settlement ${inr(l.amount)}` })),
    { at: p.createdAt, t: "Player onboarded" },
  ].sort((a, b) => b.at.localeCompare(a.at));

  const info = (k: string, v: string) => <div><dt className="text-xs text-mute">{k}</dt><dd className="font-medium">{v || "—"}</dd></div>;
  return (
    <Overlay side title={p.name} onClose={onClose}>
      <div className="flex items-center gap-2 mb-4 flex-wrap"><span className="font-mono text-mute">{p.code}</span><Status s={p.status} /><span className="text-mute">ClubGG name: {p.clubggId || "—"}</span><span className="rounded-md bg-brand/10 text-brand px-2 py-0.5 text-xs font-semibold">{p.rakebackPct}% rakeback</span></div>
      <div className="space-y-4">
        <Card title="Player information">
          {editInfo ? <PlayerDetailsForm p={p} staff onCancel={() => setEditInfo(false)} onSave={(v) => { const r = updatePlayer(id, v, "Edited by staff"); if (!r.ok) return (r as { error: string }).error; notify("Player details saved"); setEditInfo(false); return ""; }} /> : <dl className="grid grid-cols-2 gap-3">{info("Name", p.name)}{info("Instagram", "@" + p.instagram)}{info("Phone", p.phone)}{info("ClubGG Name", p.clubggId)}{info("Date joined", d(p.createdAt))}{info("Payout UPI", p.payoutUpi ?? "")}{info("Notes", p.notes)}</dl>}
          {role === "admin" && !edit && !editInfo && <div className="flex flex-wrap gap-2 mt-3"><button className="btn" onClick={() => setEditInfo(true)}>Edit details</button><button className="btn" onClick={() => { setEdit(true); setPct(String(p.rakebackPct)); }}>Change rakeback %</button></div>}
          {edit && (
            <div className="mt-3 grid grid-cols-2 gap-2">
              <input className="input" type="number" min={0} max={100} step="0.5" value={pct} onChange={(e) => setPct(e.target.value)} aria-label="Rakeback percentage" />
              <input className="input" placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} />
              <button className="btn btn-primary" onClick={() => run(updatePlayer(id, { rakebackPct: Number(pct) }, reason), "Rakeback % updated (audited). Past calculations keep their original rate.", () => { setEdit(false); setReason(""); })}>Save</button>
              <button className="btn" onClick={() => setEdit(false)}>Cancel</button>
              <div className="col-span-2"><ErrorText text={err} /></div>
            </div>
          )}
        </Card>
        {live && role === "admin" && (
          <Card title="Player login" sub="Lets this player sign in and see only their own data">
            <p className="text-mute mb-2">{p.hasLogin ? "A login is linked to this player." : "No login linked yet. Create the user under Authentication → Users first, then link it here."}</p>
            <div className="flex gap-2">
              <input className="input" type="email" placeholder="Player login email" value={loginEmail} onChange={(e) => setLoginEmail(e.target.value)} aria-label="Player login email" />
              <button className="btn btn-primary" onClick={async () => {
                const { error } = await supabase!.rpc("link_player_login", { p_player: id, p_email: loginEmail });
                if (error) run({ ok: false, error: error.message } as never, ""); else { run({ ok: true }, "Login linked"); setLoginEmail(""); await refresh(); }
              }}>{p.hasLogin ? "Re-link" : "Link login"}</button>
            </div>
            <ErrorText text={err} />
          </Card>
        )}
        {live && role === "admin" && (
          <Card title="Delete player" sub="Removes them from the panel and signs them out">
            <p className="text-mute mb-2">Their data is kept for 30 days. They cannot sign in again until a new request from them is approved; choosing this player in that request restores everything.</p>
            <button className="btn btn-danger" onClick={() => setDel(true)}>Delete player</button>
            <ErrorText text={err} />
          </Card>
        )}
        {del && (
          <Confirm title={`Delete ${p.name}?`} confirm="Delete player" danger onClose={() => setDel(false)}
            body={<p>{p.name} loses access now. Their payments, credits and history stay for 30 days and come back if you approve a new request from them in that time.</p>}
            onConfirm={() => { void (async () => {
              const { error } = await supabase!.rpc("delete_player", { p_player: id });
              if (error) { notify("Could not delete: " + error.message); return; }
              notify(`${p.name} deleted. Data kept for 30 days.`); onClose(); await refresh();
            })(); }} />
        )}
        <Card title="Financial summary">
          <dl className="grid grid-cols-3 gap-3">
            {info("Total deposits", inr(deposits))}{info("Latest rake", cur ? inr(cur.rake) : "—")}{info("Rakeback %", p.rakebackPct + "%")}
            {info("Gross rakeback", cur ? inr(cur.gross) : "—")}{info("Credits taken", inr(taken))}{info("Final settlement", cur ? inr(owed.finalFor(cur)) : "—")}
            {info("Total paid out", inr(settled))}{info("Owes us now", inr(owed.owedNow(id)))}{owed.refundDue(id) > 0 && info("Refund due to player", inr(owed.refundDue(id)))}
          </dl>
        </Card>
        <Card title="Payment history" pad={false}><Table head={["Payment", "Amount", "Status", ""]} rows={payments.map((x) => [x.code, inr(x.amount), <Status key="s" s={x.status} />, <button key="b" className="btn" onClick={() => setPay(x.id)}>View</button>])} empty="No payments." /></Card>
        <Card title="Credit history" pad={false}><Table head={["Date", "Amount", "Reason", "Status"]} rows={credits.map((x) => [d(x.date), inr(x.amount), x.reason, <Status key="s" s={x.status} />])} empty="No credits." /></Card>
        <Card title="Rake history" pad={false}><Table head={["Week", "Rake"]} rows={rake.map((x) => [weekLabel(x.weekStart), inr(x.rake)])} empty="No rake recorded." /></Card>
        <Card title="Rakeback history" pad={false}><Table head={["Week", "Gross", "Credits", "Final", "Status"]} rows={calcs.map((x) => [weekLabel(x.weekStart), inr(x.gross), inr(x.credits), inr(owed.finalFor(x)), <Status key="s" s={x.status} />])} empty="Nothing calculated yet." /></Card>
        <Card title="Activity timeline">{timeline.slice(0, 15).map((e, i) => <div key={i} className="flex gap-3 py-1.5 border-t first:border-0 border-line"><span className="text-mute w-32 shrink-0 text-xs pt-0.5">{dt(e.at)}</span><span>{e.t}</span></div>)}</Card>
      </div>
      {pay && <PaymentDrawer id={pay} onClose={() => setPay(null)} />}
    </Overlay>
  );
}
