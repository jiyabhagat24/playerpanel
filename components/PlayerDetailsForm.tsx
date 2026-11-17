"use client";
import { useState } from "react";
import { PLAYER_GROUPS, type Player, type PlayerGroup } from "@/lib/types";
import { ErrorText, Field } from "./ui";

export type Details = { name: string; instagram: string; phone: string; clubggId: string; payoutUpi: string; notes: string; group?: PlayerGroup };

/** Same rules as the database function update_my_details, checked here first for instant feedback. */
export function checkDetails(v: Details): string {
  if (v.name.trim().length < 2 || v.name.trim().length > 80) return "Name must be 2 to 80 characters.";
  if (!/^[A-Za-z0-9._]{1,40}$/.test(v.instagram.trim().replace(/^@/, ""))) return "Enter a valid Instagram username.";
  if (v.phone.trim() && !/^[0-9 +()-]{6,20}$/.test(v.phone.trim())) return "Enter a valid phone number.";
  if (v.clubggId.trim().length > 40) return "ClubGG Name is too long.";
  if (v.payoutUpi.trim() && !/^[A-Za-z0-9._-]{2,64}@[A-Za-z][A-Za-z0-9]{1,30}$/.test(v.payoutUpi.trim())) return "Enter a valid UPI ID like name@bank.";
  return "";
}

/** Edit a player's contact details. `staff` adds the internal Notes field. */
export function PlayerDetailsForm({ p, staff, onSave, onCancel }: { p: Player; staff?: boolean; onSave: (v: Details) => Promise<string> | string; onCancel: () => void }) {
  const [v, setV] = useState<Details>({ name: p.name, instagram: p.instagram, phone: p.phone, clubggId: p.clubggId, payoutUpi: p.payoutUpi ?? "", notes: p.notes, group: p.group });
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const set = (k: keyof Details) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const bad = checkDetails(v); if (bad) { setErr(bad); return; }
    setBusy(true); const e2 = await onSave({ ...v, instagram: v.instagram.trim().replace(/^@/, "") }); setBusy(false);
    setErr(e2 || "");
  };
  return (
    <form onSubmit={submit} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <Field label="Name"><input className="input" value={v.name} onChange={set("name")} maxLength={80} required autoComplete="name" /></Field>
      <Field label="Instagram username"><input className="input" value={v.instagram} onChange={set("instagram")} maxLength={41} required placeholder="yourhandle" /></Field>
      <Field label="Phone (optional)"><input className="input" type="tel" value={v.phone} onChange={set("phone")} maxLength={20} autoComplete="tel" /></Field>
      <Field label="ClubGG Name (optional)"><input className="input" value={v.clubggId} onChange={set("clubggId")} maxLength={40} /></Field>
      <Field label="Payout UPI (optional)"><input className="input" value={v.payoutUpi} onChange={set("payoutUpi")} maxLength={96} placeholder="name@bank" /></Field>
      {staff && <Field label="Group (credit list)"><select className="input" value={v.group ?? "daily"} onChange={set("group")}>{PLAYER_GROUPS.map(([g, l]) => <option key={g} value={g}>{l}</option>)}</select></Field>}
      {staff && <label className="sm:col-span-2"><span className="label">Notes (team only)</span><textarea className="input" rows={2} value={v.notes} onChange={set("notes")} maxLength={500} /></label>}
      <div className="sm:col-span-2"><ErrorText text={err} /></div>
      <div className="sm:col-span-2 flex justify-end gap-2"><button type="button" className="btn" onClick={onCancel}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save details"}</button></div>
    </form>
  );
}
