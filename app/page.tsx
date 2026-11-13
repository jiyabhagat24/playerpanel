"use client";
import Link from "next/link";
import { useState } from "react";
import dynamic from "next/dynamic";
import { Card, PageHeader, Stat, Status, Table } from "@/components/ui";
import { PaymentDrawer } from "@/components/PaymentDrawer";
import { useStore } from "@/lib/store";
import { ago, inr, label, mask } from "@/lib/format";
import { sumMoney, weekRows } from "@/lib/calc";
import { useOwedCtx } from "@/components/OwedProvider";
import { currentWeek } from "@/components/WeekPicker";
import { TodaySummary } from "@/components/TodaySummary";

const RakeChart = dynamic(() => import("@/components/RakeChart"), { ssr: false, loading: () => <div className="h-56 grid place-items-center text-mute">Loading chart…</div> });

export default function Dashboard() {
  const { db } = useStore();
  const owed = useOwedCtx();
  const [open, setOpen] = useState<string | null>(null);
  const wk = currentWeek();
  const rows = weekRows(db, wk); // same figures as the Rake, Rakeback and Settlement pages
  const rakeTotal = sumMoney(rows.map((r) => r.rake));
  const gross = sumMoney(rows.map((r) => r.gross));
  const credits = sumMoney(rows.map((r) => r.credits));
  const finals = rows.map((r) => (r.calc ? owed.finalFor({ id: r.calc.id, net: r.net }) : r.net)); // net + adjustments
  const settlement = sumMoney(finals);
  const toPay = sumMoney(rows.map((r, i) => owed.payoutOf(finals[i], r.calc?.id)));
  const owedBack = owed.outstanding();
  const pend = db.payments.filter((p) => p.status === "pending").length;
  const awaiting = db.payments.filter((p) => ["under_review", "mismatch", "duplicate"].includes(p.status)).length;
  const name = (id: string) => db.players.find((p) => p.id === id)?.name ?? "—";
  const chart = rows.filter((r) => r.rake > 0).map((r) => ({ name: name(r.playerId).split(" ")[0], rake: r.rake })).sort((a, b) => b.rake - a.rake).slice(0, 8);

  const events = [
    ...db.audit.map((a) => ({ at: a.at, t: `${label(a.entity)} ${a.action}${a.newValue ? " · " + a.newValue : ""}` })),
    ...db.players.filter((p) => !p.deletedAt).map((p) => ({ at: p.createdAt, t: `New player · ${p.name}` })),
    ...db.payments.map((p) => ({ at: p.createdAt, t: `Payment submitted · ${name(p.playerId)} ${inr(p.amount)}` })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 9);

  return (
    <>
      <PageHeader title="Dashboard" desc="Players, payments and settlements at a glance." />
      <TodaySummary />
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-5 mb-5">
        <Stat label="Total players" value={db.players.filter((p) => !p.deletedAt).length} hint="Everyone who has joined" />
        <Stat label="Active players" value={db.players.filter((p) => p.status === "active").length} hint="Players who are switched on" />
        <Stat label="Pending payments" value={pend} hint="Payments waiting to be checked" />
        <Stat label="Awaiting verification" value={awaiting} hint="Payments that need a closer look" tone={awaiting ? "text-amber-600 dark:text-amber-300" : ""} />
        <Stat label="This week's rake" value={inr(rakeTotal)} hint="Rake players made this week" />
        <Stat label="This week's gross rakeback" value={inr(gross)} hint="What players earned back" />
        <Stat label="Outstanding credits" value={inr(credits)} hint="Advances given this week" />
        <Stat label="Net settlement" value={inr(settlement)} hint="Earned back, minus advances, plus fixes" />
        <Stat label="To pay out" value={owed.loaded ? inr(toPay) : "…"} tone="text-brand" hint="Money we pay players this week" />
        <Stat label="Owed back" value={owed.loaded ? inr(owedBack) : "…"} tone={owedBack > 0 ? "text-red-600 dark:text-red-400" : ""} hint="Money players owe us now" />
      </div>
      <div className="grid gap-4 lg:grid-cols-3 mb-4">
        <div className="lg:col-span-2"><Card title="Recent payments" sub="Latest claims" actions={<Link className="btn" href="/payments">All payments</Link>} pad={false}>
          <Table head={["Player", "Amount", "Method", "UTR", "Status", "Time", ""]} rows={db.payments.slice(0, 7).map((p) => [
            name(p.playerId), inr(p.amount), "UPI", <span key="u" className="font-mono">{mask(p.utr)}</span>, <Status key="s" s={p.status} />, ago(p.createdAt),
            <button key="a" className="btn" onClick={() => setOpen(p.id)}>View</button>])} />
        </Card></div>
        <Card title="This week's rake" sub="Top players">
          <RakeChart data={chart} />
        </Card>
      </div>
      <Card title="Recent player activity">
        {events.map((e, i) => <div key={i} className="flex gap-3 py-2 border-t first:border-0 border-line"><span className="mt-1.5 h-2 w-2 rounded-full bg-brand shrink-0" /><span className="flex-1">{e.t}</span><span className="text-mute text-xs">{ago(e.at)}</span></div>)}
      </Card>
      {open && <PaymentDrawer id={open} onClose={() => setOpen(null)} />}
    </>
  );
}
