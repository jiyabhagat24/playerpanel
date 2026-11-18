"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { Card, ErrorText, Field, Overlay, PageHeader, Status, Table, useAct } from "@/components/ui";
import { useStore } from "@/lib/store";
import { bizDay, abc } from "@/lib/format";
import { DeleteRecord } from "@/components/DeleteRecord";
import CreditList from "@/components/CreditList";
import AdjustCredit from "@/components/AdjustCredit";
import { PLAYER_GROUPS, type PlayerGroup } from "@/lib/types";
import { d, inr } from "@/lib/format";

export default function Credits() {
  const { db, allowed, addCredit } = useStore();
  const { err, run, setErr } = useAct();
  const [adding, setAdding] = useState(false);
  // Daily Grinders, High Stakes and Agents: a player, deducted in their settlement. In-House (team, salary): a typed name, tracked manually.
  const [cat, setCat] = useState<PlayerGroup>("daily");
  const typed = cat === "in_house";
  const today = bizDay(); // panel day (12 PM to 6 AM IST)
  const day = (s: string) => new Date(s + "T00:00:00").toLocaleDateString("en-IN", { weekday: "long" });
  return (
    <>
      <PageHeader title="Credits" desc="Mid-week advances. They are recorded separately and deducted only from the Monday payable, never from gross rakeback."
        actions={allowed("credits") && <button className="btn btn-primary" onClick={() => { setErr(""); setCat("daily"); setAdding(true); }}><Plus size={14} />Issue credit</button>} />
      <div className="space-y-4">
      <CreditList />
      <Card title="All credits given" pad={false}>
        <Table head={["Who", "Amount", "Date", "Reason", "Approved by", "Status", "Notes", ""]} empty="No credits issued."
          rows={db.credits.map((c) => [<span key="n" className="font-medium">{c.playerId ? db.players.find((p) => p.id === c.playerId)?.name : <>{c.holderName} <span className="text-mute font-normal text-xs">({c.group === "in_house" ? "in-house" : c.group === "agent" ? "agent" : "not a player"})</span></>}</span>, inr(c.amount), `${day(c.date)}, ${d(c.date)}`, c.reason,
            db.admins.find((a) => a.id === c.approvedBy)?.name ?? "—", <Status key="s" s={c.status} />, c.notes || "—", <span key="x" className="flex gap-1"><AdjustCredit c={c} who={c.playerId ? db.players.find((p) => p.id === c.playerId)?.name ?? "player" : c.holderName ?? ""} /><DeleteRecord table="credits" id={c.id} what="credit" /></span>])} />
      </Card>
      </div>
      {adding && (
        <Overlay title="Issue credit" onClose={() => setAdding(false)}>
          <form className="grid grid-cols-2 gap-3" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget);
            run(addCredit({ playerId: typed ? "" : String(f.get("p") ?? ""), holderName: typed ? String(f.get("name")) : undefined, group: cat, amount: Number(f.get("a")), date: String(f.get("d")), reason: String(f.get("r")), notes: String(f.get("n")) }), typed ? "Credit added to the credit list." : "Credit issued. It will be deducted at settlement.", () => setAdding(false)); }}>
            <Field label="Category"><select className="input" value={cat} onChange={(e) => setCat(e.target.value as PlayerGroup)}>{abc(PLAYER_GROUPS).map(([g, l]) => <option key={g} value={g}>{l}</option>)}</select></Field>
            {typed
              ? <Field label="Name"><input name="name" className="input" required maxLength={60} placeholder="e.g. Vaishnavi, Club expense" autoFocus /></Field>
              : <Field label="Player"><select name="p" className="input" required>{abc(db.players.filter((p) => p.status === "active")).map((p) => <option key={p.id} value={p.id}>{p.name} · {p.rakebackPct}%</option>)}</select></Field>}
            <Field label="Amount (₹)"><input name="a" type="number" min="1" step="0.01" className="input" required /></Field>
            <Field label="Date"><input name="d" type="date" defaultValue={today} className="input" required /></Field>
            <Field label="Reason" span><input name="r" className="input" defaultValue="Mid-week request" required /></Field>
            <Field label="Notes" span><textarea name="n" className="input" rows={2} /></Field>
            <p className="col-span-2 text-xs text-mute">Approved by {db.admins.find((a) => a.id === db.currentAdminId)?.name}. {cat === "in_house" ? "Team credit: tracked here and handled manually (deducted from salary), not from any settlement." : "Deducted from this player's weekly settlement. Gross rakeback is not changed."}</p>
            <div className="col-span-2 flex justify-end gap-2"><button type="button" className="btn" onClick={() => setAdding(false)}>Cancel</button><button className="btn btn-primary">Issue credit</button></div>
            <div className="col-span-2"><ErrorText text={err} /></div>
          </form>
        </Overlay>
      )}
    </>
  );
}
