"use client";
import { useState } from "react";
import { Plus, Search } from "lucide-react";
import { Badge, Card, PageHeader, Status, Table } from "@/components/ui";
import { PaymentDrawer } from "@/components/PaymentDrawer";
import { NewPayment } from "@/components/NewPayment";
import { useStore } from "@/lib/store";
import { DeleteRecord } from "@/components/DeleteRecord";
import { dt, inr, label, mask, abc } from "@/lib/format";

export default function Payments() {
  const { db, allowed } = useStore();
  const [q, setQ] = useState(""); const [st, setSt] = useState("all"); const [open, setOpen] = useState<string | null>(null); const [adding, setAdding] = useState(false);
  const pl = (id: string) => db.players.find((p) => p.id === id);
  const rows = db.payments.filter((p) => (st === "all" || p.status === st) && [pl(p.playerId)?.name, pl(p.playerId)?.code, p.utr, p.code].join(" ").toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <PageHeader title="Payments" desc="Every deposit claim, with its verification state." actions={allowed("create_payment") && <button className="btn btn-primary" onClick={() => setAdding(true)}><Plus size={14} />New payment</button>} />
      <Card pad={false}>
        <div className="flex flex-wrap gap-2 p-3">
          <div className="relative flex-1 min-w-[200px]"><Search size={14} className="absolute left-2.5 top-2.5 text-mute" /><input className="input !pl-8" placeholder="Search player, payment ID or UTR" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search payments" /></div>
          <select className="input !w-auto" value={st} onChange={(e) => setSt(e.target.value)} aria-label="Status"><option value="all">All statuses</option>{abc(["pending", "under_review", "verified", "rejected", "duplicate", "mismatch"]).map((s) => <option key={s} value={s}>{label(s)}</option>)}</select>
        </div>
        <Table head={["Payment", "Player", "Amount", "Account", "UTR", "Time", "Proof", "Status", "Verified by", ""]} empty="No payments match."
          rows={rows.map((p) => [
            <span key="c" className="font-mono">{p.code}</span>, pl(p.playerId)?.name, (p.amount > 0 ? inr(p.amount) : "—"), db.accounts.find((a) => a.id === p.accountId)?.identifier ?? (p.paidTo ? <span key="pt" className="text-red-600 dark:text-red-400">{p.paidTo} (not ours)</span> : "—"),
            <span key="u" className="font-mono">{p.utr ? mask(p.utr) : "—"}</span>, dt(p.paymentTs), p.proofUrl ? <Badge key="p" tone="gray">Attached</Badge> : <span key="p" className="text-mute">None</span>,
            <Status key="s" s={p.status} />, p.verifiedBy ? `${db.admins.find((a) => a.id === p.verifiedBy)?.name} · ${dt(p.verifiedAt)}` : "—",
            <span key="v" className="flex gap-1"><button className="btn" onClick={() => setOpen(p.id)}>View</button><DeleteRecord table="payments" id={p.id} what={`payment ${p.code}`} /></span>])} />
      </Card>
      {open && <PaymentDrawer id={open} onClose={() => setOpen(null)} />}
      {adding && <NewPayment onClose={() => setAdding(false)} />}
    </>
  );
}
