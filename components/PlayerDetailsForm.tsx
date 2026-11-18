"use client";
import { useState } from "react";
import type { Player } from "@/lib/types";
import { ErrorText, Field } from "./ui";

export type Details = { name: string; instagram: string; phone: string; clubggId: string; payoutUpi: string; notes: string };

/** Rules players must meet (sign-up and My details). The same checks run in the database for new sign-ups. */
export const IG_RE = /^[A-Za-z0-9._]{1,30}$/;
/** Phone is just the 10-digit mobile number. Typing/pasting "+91 98100 00000", "919810000000" or "09810000000" becomes "9810000000". */
export const cleanPhone = (v: string) => {
  let d = v.replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  else if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return d.slice(0, 10);
};
export const okPhone = (v: string) => /^[6-9]\d{9}$/.test(v);
/** "NA", "N/A", "none", "-", "xxx"… typed just to fill a required box. Same list as the database check on sign-ups. */
export const PLACEHOLDER_RE = /^(n\/?a|n\.?a\.?|none|nil|null|no|nothing|not ?available|-+|\.+|x+|0+)$/i;
export const isPlaceholder = (v: string) => PLACEHOLDER_RE.test(v.trim().replace(/^@/, ""));
export function checkPlayer(v: { instagram: string; clubggId: string; phone: string }): string {
  if (isPlaceholder(v.instagram)) return "Enter your real Instagram username (not NA).";
  if (!IG_RE.test(v.instagram.trim().replace(/^@/, ""))) return "Enter your Instagram username (letters, numbers, . and _ only, no spaces).";
  if (!v.clubggId.trim()) return "ClubGG Name is required.";
  if (isPlaceholder(v.clubggId)) return "Enter your real ClubGG Name (not NA).";
  if (v.clubggId.trim().length > 40) return "ClubGG Name is too long.";
  if (!okPhone(v.phone.trim())) return "Enter your 10-digit mobile number (no +91).";
  return "";
}

/** Players are checked strictly. Staff can save a player as-is (only the name is required), so old sign-ups never block an edit. */
export function checkDetails(v: Details, staff = false): string {
  if (v.name.trim().length < 2 || v.name.trim().length > 80) return "Name must be 2 to 80 characters.";
  if (!staff) { const bad = checkPlayer(v); if (bad) return bad; }
  if (v.payoutUpi.trim() && !/^[A-Za-z0-9._-]{2,64}@[A-Za-z][A-Za-z0-9]{1,30}$/.test(v.payoutUpi.trim())) return "Enter a valid UPI ID like name@bank.";
  return "";
}

/** Edit a player's contact details. `staff` adds the internal Notes field. */
export function PlayerDetailsForm({ p, staff, onSave, onCancel }: { p: Player; staff?: boolean; onSave: (v: Details) => Promise<string> | string; onCancel: () => void }) {
  const [v, setV] = useState<Details>({ name: p.name, instagram: p.instagram, phone: p.phone, clubggId: p.clubggId, payoutUpi: p.payoutUpi ?? "", notes: p.notes });
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const set = (k: keyof Details) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const bad = checkDetails(v, staff); if (bad) { setErr(bad); return; }
    setBusy(true); const e2 = await onSave({ ...v, instagram: v.instagram.trim().replace(/^@/, "") }); setBusy(false);
    setErr(e2 || "");
  };
  return (
    <form onSubmit={submit} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <Field label="Name"><input className="input" value={v.name} onChange={set("name")} maxLength={80} required autoComplete="name" /></Field>
      <Field label="Instagram username"><input className="input" value={v.instagram} onChange={set("instagram")} maxLength={41} required={!staff} placeholder="yourhandle" /></Field>
      <Field label="Phone (10 digits)"><input className="input" type="tel" inputMode="numeric" value={v.phone} onChange={(e) => setV({ ...v, phone: cleanPhone(e.target.value) })} maxLength={16} required={!staff} autoComplete="tel-national" placeholder="10-digit mobile number" /></Field>
      <Field label="ClubGG Name"><input className="input" value={v.clubggId} onChange={set("clubggId")} maxLength={40} required={!staff} /></Field>
      <Field label="Payout UPI (optional)"><input className="input" value={v.payoutUpi} onChange={set("payoutUpi")} maxLength={96} placeholder="name@bank" /></Field>
      {staff && <label className="sm:col-span-2"><span className="label">Notes (team only)</span><textarea className="input" rows={2} value={v.notes} onChange={set("notes")} maxLength={500} /></label>}
      <div className="sm:col-span-2"><ErrorText text={err} /></div>
      <div className="sm:col-span-2 flex justify-end gap-2"><button type="button" className="btn" onClick={onCancel}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save details"}</button></div>
    </form>
  );
}
