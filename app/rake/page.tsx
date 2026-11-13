"use client";
import { useState } from "react";
import { Card, ErrorText, PageHeader, Status, Table, useAct } from "@/components/ui";
import { WeekPicker, currentWeek } from "@/components/WeekPicker";
import { useStore } from "@/lib/store";
import { inr, weekLabel } from "@/lib/format";
import { rowFor, sumMoney } from "@/lib/calc";
import { useOwedCtx } from "@/components/OwedProvider";

export default function Rake() {
  const { db, allowed, setRake } = useStore();
  const owed = useOwedCtx();
  const { err, run } = useAct();
  const [wk, setWk] = useState(currentWeek());
  const [edit, setEdit] = useState<{ id: string; v: string } | null>(null);
  const canEdit = allowed("rake");

  const rows = db.players.filter((p) => p.status === "active" || db.rake.some((r) => r.playerId === p.id && r.weekStart === wk)).map((p) => {
    const f = rowFor(db, p.id, wk);
    return [p, db.rake.find((r) => r.playerId === p.id && r.weekStart === wk), f.rake, f.pct, f.gross, f.credits, f.calc, f.calc ? owed.finalFor({ id: f.calc.id, net: f.net }) : f.net] as const;
  });
  const total = sumMoney(rows.map((r) => r[2]));

  return (
    <>
      <PageHeader title="Rake" desc="Weekly rake per player. Gross rakeback = rake × the player's own rakeback %." actions={<WeekPicker value={wk} onChange={setWk} />} />
      <Card title={`Week ${weekLabel(wk)}`} sub={`Total rake ${inr(total)}`} pad={false}>
        <Table head={["Player", "Week", "Rake", "Rakeback %", "Gross rakeback", "Credits", "Final settlement", "Status", ""]}
          rows={rows.map(([p, rec, rake, pct, gross, credits, calc, net]) => [
            <span key="n" className="font-medium">{p.name}</span>, weekLabel(wk),
            edit?.id === p.id ? <input key="e" autoFocus className="input !w-28" type="number" min={0} value={edit.v} onChange={(e) => setEdit({ id: p.id, v: e.target.value })} aria-label="Rake amount" /> : inr(rake),
            pct + "%", inr(gross), credits ? inr(credits) : "—", <strong key="net">{inr(net)}</strong>,
            calc ? <Status key="s" s={calc.status} /> : <span key="s" className="text-mute">Not calculated</span>,
            canEdit ? (edit?.id === p.id
              ? <span key="a" className="flex gap-1"><button className="btn btn-primary" onClick={() => run(setRake(p.id, wk, Number(edit.v)), "Rake saved", () => setEdit(null))}>Save</button><button className="btn" onClick={() => setEdit(null)}>Cancel</button></span>
              : <button key="a" className="btn" disabled={!!calc && ["approved", "settled"].includes(calc.status)} onClick={() => setEdit({ id: p.id, v: String(rec?.rake ?? 0) })}>{rec ? "Edit" : "Add rake"}</button>) : "",
          ])} />
        <div className="px-4 pb-3"><ErrorText text={err} /></div>
      </Card>
    </>
  );
}
