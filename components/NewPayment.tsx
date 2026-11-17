"use client";
import { abc } from "@/lib/format";
import { useState } from "react";
import { ErrorText, Field, Overlay, useAct } from "@/components/ui";
import { useStore } from "@/lib/store";
import { PROOF_BUCKET, supabase } from "@/lib/supabase";

export function NewPayment({ onClose }: { onClose: () => void }) {
  const { db, addPayment } = useStore();
  const { err, run, setErr } = useAct();
  const [busy, setBusy] = useState(false);
  const local = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);

  const submit = async (f: HTMLFormElement) => {
    setBusy(true);
    try {
      const fd = new FormData(f); const file = fd.get("proof") as File | null;
      let proofUrl: string | null = null;
      if (file?.size) {
        if (file.size > 700000 || !["image/png", "image/jpeg", "image/webp"].includes(file.type)) throw new Error("Proof must be PNG/JPEG/WebP up to 700 KB.");
        if (supabase) {
          const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
          const path = crypto.randomUUID() + "." + ext;
          const up = await supabase.storage.from(PROOF_BUCKET).upload(path, file, { contentType: file.type });
          if (up.error) throw new Error("Upload failed: " + up.error.message);
          proofUrl = path;
        } else proofUrl = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = () => rej(new Error("Could not read file")); r.readAsDataURL(file); });
      }
      run(addPayment({ playerId: String(fd.get("player")), accountId: String(fd.get("account")), amount: Number(fd.get("amount")), utr: String(fd.get("utr")), paymentTs: new Date(String(fd.get("ts"))).toISOString(), proofUrl }), "Payment recorded and checked against merchant records", onClose);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Overlay title="New payment" onClose={onClose} wide>
      <form onSubmit={(e) => { e.preventDefault(); submit(e.currentTarget); }} className="grid grid-cols-2 gap-3">
        <Field label="Player"><select name="player" className="input" required>{abc(db.players.filter((p) => p.status === "active")).map((p) => <option key={p.id} value={p.id}>{p.name} · {p.code}</option>)}</select></Field>
        <Field label="Payment account"><select name="account" className="input">{abc(db.accounts.filter((a) => a.status === "active")).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
        <Field label="Amount (₹)"><input name="amount" type="number" min="1" step="0.01" className="input" required /></Field>
        <Field label="UTR / reference"><input name="utr" className="input font-mono" required minLength={6} maxLength={40} /></Field>
        <Field label="Payment time (IST)"><input name="ts" type="datetime-local" defaultValue={local} className="input" required /></Field>
        <Field label="Screenshot (supporting evidence only)"><input name="proof" type="file" accept="image/png,image/jpeg,image/webp" className="input !py-1" /></Field>
        <p className="col-span-2 text-xs text-mute">The claim is checked against merchant records automatically. The screenshot never marks it verified.</p>
        <div className="col-span-2 flex justify-end gap-2"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy}>Save payment</button></div>
        <div className="col-span-2"><ErrorText text={err} /></div>
      </form>
    </Overlay>
  );
}

