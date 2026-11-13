"use client";
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { Card, Confirm, ErrorText, PageHeader, Status, Table, useAct } from "@/components/ui";
import { useStore } from "@/lib/store";
import { PERMS, ROLE_DESC } from "@/lib/logic";
import { dt, label } from "@/lib/format";
import type { Role } from "@/lib/types";

const ROLES = Object.keys(ROLE_DESC) as Role[];
const STAFF_ROLES = ROLES.filter((r) => r !== "player") as ("admin" | "employee")[];

export default function Settings() {
  const { db, live, allowed, addAdmin, updateAdmin, addAccount, setSettings, resetDemo, me, refresh, notify } = useStore();
  const [rm, setRm] = useState<{ id: string; name: string } | null>(null);
  const { err, run } = useAct();
  const can = allowed("admin");
  const perms = Object.keys(PERMS) as (keyof typeof PERMS)[];
  return (
    <>
      <PageHeader title="Settings" desc="Admins, roles, payment accounts and system settings." />
      {!can && <p className="card p-3 mb-4 text-mute">Only a Super Admin can change these settings. You can view them.</p>}
      <div className="space-y-4">
        <Card title="Admin users" pad={false}>
          <Table head={["Name", "Email", "Role", "Status", "Added", ""]} rows={db.admins.filter((a) => !a.removedAt).map((a) => [a.name, a.email,
            can ? <select key="r" className="input !w-auto" value={a.role} aria-label="Role" onChange={(e) => run(updateAdmin(a.id, { role: e.target.value as "admin" | "employee" }), "Role updated")}>{STAFF_ROLES.map((r) => <option key={r} value={r}>{label(r)}</option>)}</select> : label(a.role),
            can ? <button key="s" className="btn" onClick={() => run(updateAdmin(a.id, { status: a.status === "active" ? "disabled" : "active" }), "Status updated")}>{a.status === "active" ? "Disable" : "Enable"}</button> : <Status key="s" s={a.status} />, dt(a.createdAt),
            can && live && a.email !== me.email ? <button key="d" className="btn !px-2 btn-danger" aria-label={`Remove ${a.name}`} title="Remove" onClick={() => setRm({ id: a.id, name: a.name })}><Trash2 size={14} /></button> : ""])} />
          {can && <form className="flex flex-wrap gap-2 p-3 border-t border-line" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget);
            run(addAdmin({ name: String(f.get("n")), email: String(f.get("e")), role: String(f.get("r")) as "admin" | "employee" }), "Admin added", () => (e.target as HTMLFormElement).reset()); }}>
            <input name="n" className="input !w-44" placeholder="Name" required /><input name="e" type="email" className="input !w-56" placeholder="Email" required />
            <select name="r" className="input !w-auto" defaultValue="employee">{STAFF_ROLES.map((r) => <option key={r} value={r}>{label(r)}</option>)}</select><button className="btn btn-primary">Add admin</button></form>}
          <div className="px-3 pb-3"><ErrorText text={err} /></div>
          {rm && (
            <Confirm title={`Remove ${rm.name}?`} confirm="Remove" danger onClose={() => setRm(null)}
              body={<p>{rm.name} loses access immediately and their login is deleted. Past records they created or approved are kept.</p>}
              onConfirm={() => { void (async () => {
                const { error } = await supabase!.rpc("delete_admin", { p_id: rm.id });
                if (error) { notify("Could not remove: " + error.message); return; }
                notify(`${rm.name} removed`); await refresh();
              })(); }} />
          )}
        </Card>
        <Card title="Roles & permissions" pad={false}>
          <Table head={["Role", "Can do", ...perms.map((p) => label(p))]} rows={ROLES.map((r) => [<strong key="r">{label(r)}</strong>, ROLE_DESC[r], ...perms.map((p) => (PERMS[p].includes(r) ? "✓" : "—"))])} />
        </Card>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Payment accounts" pad={false}>
            <Table head={["Name", "Identifier", "Status"]} rows={db.accounts.map((a) => [a.name, <span key="i" className="font-mono">{a.identifier}</span>, <Status key="s" s={a.status} />])} />
            {can && <form className="flex gap-2 p-3 border-t border-line" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget);
              run(addAccount(String(f.get("n")), String(f.get("i"))), "Account added", () => (e.target as HTMLFormElement).reset()); }}>
              <input name="n" className="input" placeholder="Account name" required /><input name="i" className="input" placeholder="Identifier" required /><button className="btn btn-primary">Add</button></form>}
          </Card>
          <Card title="System settings">
            <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget);
              run(setSettings({ defaultRakeback: Number(f.get("r")), timeToleranceMin: Number(f.get("t")) }), "Settings saved"); }}>
              <label><span className="label">Default rakeback % for new players</span><input name="r" type="number" min={0} max={100} className="input" defaultValue={db.settings.defaultRakeback} disabled={!can} /></label>
              <label><span className="label">Payment time tolerance (minutes)</span><input name="t" type="number" min={1} className="input" defaultValue={db.settings.timeToleranceMin} disabled={!can} /></label>
              <div className="flex gap-2"><button className="btn btn-primary" disabled={!can}>Save</button>{!live && <button type="button" className="btn" onClick={resetDemo}>Reset demo data</button>}</div>
            </form>
          </Card>
        </div>
        <Card title="Audit log" sub="Who changed what, and why" pad={false}>
          <Table head={["When", "Who", "Entity", "Action", "Old", "New", "Reason"]} empty="No audit entries yet." rows={db.audit.slice(0, 40).map((a) => [dt(a.at), db.admins.find((x) => x.id === a.actor)?.name, label(a.entity), a.action, a.oldValue || "—", a.newValue || "—", a.reason || "—"])} />
        </Card>
      </div>
    </>
  );
}
