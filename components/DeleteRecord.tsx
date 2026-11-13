"use client";
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Confirm } from "./ui";
import { useStore } from "@/lib/store";
import { supabase } from "@/lib/supabase";

/** Admin-only trash icon for one transaction row. The row is copied to the deleted-records log, then removed. */
export function DeleteRecord({ table, id, what, onDone }: { table: string; id: string; what: string; onDone?: () => unknown }) {
  const { role, live, refresh, notify } = useStore();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  if (!live || role !== "admin") return null;
  const del = async () => {
    const { error } = await supabase!.rpc("delete_record", { p_table: table, p_id: id, p_reason: reason.trim() });
    if (error) { notify("Could not delete: " + error.message); return; }
    notify(`${what} deleted`); setReason(""); await Promise.all([refresh(), onDone?.()]);
  };
  return (<>
    <button type="button" className="btn !px-2 btn-danger" aria-label={`Delete ${what}`} title="Delete" onClick={() => { setReason(""); setOpen(true); }}><Trash2 size={14} /></button>
    {open && (
      <Confirm title={`Delete ${what}?`} confirm="Delete" danger onClose={() => setOpen(false)}
        body={<><p>It disappears from lists and totals. A copy stays in the deleted-records log with your name and the reason.</p>
          <textarea className="input mt-3" rows={2} placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason" /></>}
        onConfirm={() => { if (!reason.trim()) return "A reason is required."; void del(); }} />
    )}
  </>);
}
