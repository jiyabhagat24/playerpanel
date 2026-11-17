"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { Card, ErrorText, Field, Overlay, PageHeader, Status, Table, useAct } from "@/components/ui";
import { useStore } from "@/lib/store";
import { ago, label, abc } from "@/lib/format";

export default function Support() {
  const { db, allowed, addTicket, updateTicket } = useStore();
  const { err, run, setErr } = useAct();
  const [st, setSt] = useState("all"); const [adding, setAdding] = useState(false);
  const can = allowed("support");
  const rows = db.tickets.filter((t) => st === "all" || t.status === st);
  return (
    <>
      <PageHeader title="Support" desc="Internal tickets from player conversations." actions={can && <button className="btn btn-primary" onClick={() => { setErr(""); setAdding(true); }}><Plus size={14} />New ticket</button>} />
      <Card pad={false}>
        <div className="p-3"><select className="input !w-auto" value={st} onChange={(e) => setSt(e.target.value)} aria-label="Status"><option value="all">All statuses</option>{abc(["open", "in_progress", "waiting", "resolved"]).map((s) => <option key={s} value={s}>{label(s)}</option>)}</select></div>
        <Table head={["Ticket", "Player", "Issue", "Category", "Status", "Assigned", "Created", "Updated"]} empty="No tickets."
          rows={rows.map((t) => [<span key="c" className="font-mono">{t.code}</span>, db.players.find((p) => p.id === t.playerId)?.name, <div key="s"><div className="font-medium">{t.subject}</div><div className="text-xs text-mute">{t.description}</div></div>, t.category,
            can ? <select key="st" className="input !w-auto" value={t.status} aria-label="Ticket status" onChange={(e) => run(updateTicket(t.id, { status: e.target.value as typeof t.status }), "Ticket updated")}>{abc(["open", "in_progress", "waiting", "resolved"]).map((s) => <option key={s} value={s}>{label(s)}</option>)}</select> : <Status key="st" s={t.status} />,
            db.admins.find((a) => a.id === t.assignedTo)?.name ?? "Unassigned", ago(t.createdAt), ago(t.updatedAt)])} />
      </Card>
      {adding && (
        <Overlay title="New ticket" onClose={() => setAdding(false)}>
          <form className="grid grid-cols-2 gap-3" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget);
            run(addTicket({ playerId: String(f.get("p")), subject: String(f.get("s")), description: String(f.get("d")), category: String(f.get("c")) }), "Ticket created", () => setAdding(false)); }}>
            <Field label="Player"><select name="p" className="input">{abc(db.players).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
            <Field label="Category"><select name="c" className="input">{abc(["Payment", "Rakeback", "Credit", "Account", "General"]).map((c) => <option key={c}>{c}</option>)}</select></Field>
            <Field label="Subject" span><input name="s" className="input" required /></Field>
            <Field label="Description" span><textarea name="d" className="input" rows={3} /></Field>
            <div className="col-span-2 flex justify-end gap-2"><button type="button" className="btn" onClick={() => setAdding(false)}>Cancel</button><button className="btn btn-primary">Create</button></div>
            <div className="col-span-2"><ErrorText text={err} /></div>
          </form>
        </Overlay>
      )}
    </>
  );
}
