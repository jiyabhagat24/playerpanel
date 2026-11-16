"use client";
import { useState } from "react";
import { Calculator } from "lucide-react";
import { Card, ErrorText, PageHeader, Status, Table, useAct } from "@/components/ui";
import { Freebies } from "@/components/Freebies";
import { DayClose } from "@/components/DayClose";
import { WeekPicker, currentWeek } from "@/components/WeekPicker";
import { useStore } from "@/lib/store";
import { inr, weekLabel } from "@/lib/format";
import { sumMoney, weekRows } from "@/lib/calc";
import { useOwedCtx } from "@/components/OwedProvider";

export default function Rakeback() {
  const { db, allowed, calculateWeek } = useStore();
  const owed = useOwedCtx();
  const { err, run } = useAct();
  const [wk, setWk] = useState(currentWeek());
  const rows = weekRows(db, wk).map((f) => {
    const adj = f.calc ? owed.adjustmentsFor(f.calc.id) : 0;
    return { p: db.players.find((x) => x.id === f.playerId)!, r: { rake: f.rake }, c: f.calc, pct: f.pct, gross: f.gross, cr: f.credits, adj, net: f.calc ? owed.finalFor({ id: f.calc.id, net: f.net }) : f.net };
  });
  const tot = { g: sumMoney(rows.map((x) => x.gross)), c: sumMoney(rows.map((x) => x.cr)), a: sumMoney(rows.map((x) => x.adj)), n: sumMoney(rows.map((x) => x.net)) };
  return (
    <>
      <PageHeader title="Rakeback & Freebies" desc="FINAL SETTLEMENT = GROSS RAKEBACK − MID-WEEK CREDITS ± ADJUSTMENTS. Every step of the calculation is shown."
        actions={<><WeekPicker value={wk} onChange={setWk} />{allowed("settlement") && <button className="btn btn-primary" onClick={() => run(calculateWeek(wk), "Week calculated")}><Calculator size={14} />Calculate week</button>}</>} />
      <ErrorText text={err} />
      <div className="card p-4 mb-4 flex flex-wrap gap-x-8 gap-y-2">
        <div><div className="text-xs text-mute">Gross rakeback</div><div className="text-xl font-semibold tabular-nums">{inr(tot.g)}</div><div className="text-xs text-mute mt-1">What players earned back</div></div>
        <div className="text-2xl text-mute">−</div>
        <div><div className="text-xs text-mute">Credits</div><div className="text-xl font-semibold tabular-nums">{inr(tot.c)}</div><div className="text-xs text-mute mt-1">Advances taken</div></div>
        <div className="text-2xl text-mute">±</div>
        <div><div className="text-xs text-mute">Adjustments</div><div className="text-xl font-semibold tabular-nums">{inr(tot.a)}</div><div className="text-xs text-mute mt-1">Small fixes added later</div></div>
        <div className="text-2xl text-mute">=</div>
        <div><div className="text-xs text-mute">Final settlement</div><div className="text-xl font-semibold tabular-nums text-brand">{inr(tot.n)}</div><div className="text-xs text-mute mt-1">What we owe after all of it</div></div>
      </div>
      <Card title={`Week ${weekLabel(wk)}`} pad={false}>
        <Table head={["Player", "Rake", "Rate", "Calculation", "Gross", "Credits issued", "Final settlement", "Status"]} empty="No rake recorded for this week."
          rows={rows.map(({ p, r, c, pct, gross, cr, adj, net }) => [
            <span key="n" className="font-medium">{p.name}</span>, inr(r.rake), pct + "%",
            <span key="f" className="text-mute text-xs">{inr(r.rake)} × {pct}% = {inr(gross)}<br />{inr(gross)} − {inr(cr)}{adj ? ` ${adj > 0 ? "+" : "−"} ${inr(Math.abs(adj))}` : ""} = {inr(net)}</span>,
            inr(gross), cr ? inr(cr) : "—", <strong key="e" className={net < 0 ? "text-red-600 dark:text-red-400" : ""}>{inr(net)}{net < 0 ? " (shortfall)" : ""}</strong>,
            c ? <Status key="s" s={c.status} /> : <span key="s" className="text-mute">Preview</span>])} />
      </Card>
      <p className="text-xs text-mute mt-3">Rows marked “Preview” are live estimates. Use <strong>Calculate week</strong> to save them; approved weeks are locked and changed only through adjustments.</p>
      <DayClose />
      <div className="mt-8"><Freebies /></div>
    </>
  );
}
