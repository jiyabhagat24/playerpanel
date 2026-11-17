"use client";
import { useState } from "react";
import { Badge, Card, PageHeader, Table } from "@/components/ui";
import { useStore } from "@/lib/store";
import { dt, inr, label, abc } from "@/lib/format";

const TONE: Record<string, string> = { deposit: "blue", verified_payment: "green", credit: "amber", rake: "gray", gross_rakeback: "violet", settlement: "green", adjustment: "red" };

export default function Ledger() {
  const { db } = useStore();
  const [player, setPlayer] = useState("all"); const [type, setType] = useState("all"); const [from, setFrom] = useState(""); const [to, setTo] = useState("");
  const rows = db.ledger.filter((l) => (player === "all" || l.playerId === player) && (type === "all" || l.type === type) &&
    (!from || l.at.slice(0, 10) >= from) && (!to || l.at.slice(0, 10) <= to));
  return (
    <>
      <PageHeader title="All Transactions" desc="Append-only record of every financial movement. Entries are never edited; corrections are new adjustment entries." />
      <Card pad={false}>
        <div className="flex flex-wrap gap-2 p-3">
          <select className="input !w-auto" value={player} onChange={(e) => setPlayer(e.target.value)} aria-label="Player"><option value="all">All players</option>{abc(db.players).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          <select className="input !w-auto" value={type} onChange={(e) => setType(e.target.value)} aria-label="Type"><option value="all">All types</option>{abc(Object.keys(TONE)).map((t) => <option key={t} value={t}>{label(t)}</option>)}</select>
          <input type="date" className="input !w-auto" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" />
          <input type="date" className="input !w-auto" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" />
        </div>
        <Table head={["Date", "Player", "Type", "Amount", "Reference", "Description", "Created by", "Status"]} empty="No ledger entries match."
          rows={rows.map((l) => [dt(l.at), db.players.find((p) => p.id === l.playerId)?.name ?? "—", <Badge key="t" tone={TONE[l.type]}>{label(l.type)}</Badge>,
            <span key="a" className={`tabular-nums font-medium ${l.amount < 0 ? "text-red-600 dark:text-red-400" : ""}`}>{inr(l.amount)}</span>,
            <span key="r" className="font-mono text-xs">{l.ref.length > 14 ? l.ref.slice(0, 8) + "…" : l.ref}</span>, l.description,
            db.admins.find((a) => a.id === l.by)?.name ?? "—", <Badge key="s" tone="green">Posted</Badge>])} />
      </Card>
    </>
  );
}
