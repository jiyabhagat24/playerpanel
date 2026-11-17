"use client";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, FileImage } from "lucide-react";
import { Badge, ErrorText, Overlay, Status, useAct } from "./ui";
import { useStore } from "@/lib/store";
import { checkPayment } from "@/lib/logic";
import { dt, inr, abc } from "@/lib/format";
import { useProofUrl } from "./useProof";
import { PROOF_BUCKET, supabase } from "@/lib/supabase";
import { parseReceipt, toOcrImage } from "@/lib/ocr";
import type { Payment } from "@/lib/types";

export function PaymentDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { db, decidePayment, fillPaymentDetails, allowed } = useStore();
  const { err, run } = useAct();
  const [reason, setReason] = useState("");
  const p = db.payments.find((x) => x.id === id);
  const proof = useProofUrl(p?.proofUrl ?? null);
  if (!p) return null;
  const pl = db.players.find((x) => x.id === p.playerId)!;
  const acct = db.accounts.find((a) => a.id === p.accountId);
  const c = checkPayment(db, p);
  const open = !["verified", "rejected"].includes(p.status);
  const canAct = allowed("verify_payment");
  const act = (a: "verify" | "reject" | "review" | "flag_proof", msg: string) => run(decidePayment(p.id, a, reason), msg, () => setReason(""));

  const row = (k: string, a: string, b: string, bad?: boolean) => (
    <tr><td className="py-1.5 text-mute pr-3">{k}</td><td className="py-1.5 pr-3 tabular-nums">{a}</td><td className={`py-1.5 tabular-nums ${bad ? "text-red-600 dark:text-red-400 font-medium" : ""}`}>{b}</td></tr>
  );
  return (
    <Overlay side title={`Payment ${p.code}`} onClose={onClose}>
      <div className="flex items-center gap-2 mb-4"><Status s={p.status} />{p.proofSuspect && <Badge tone="red">Proof flagged</Badge>}<span className="text-mute">{pl.name} · {pl.code}</span></div>

      {c.flags.includes("Details needed") && <DetailsForm key={p.id} p={p} canAct={canAct} />}

      <div className="card p-4 mb-4">
        <div className="text-xs font-semibold uppercase tracking-wide text-mute mb-2">Claim vs actual payment record</div>
        <table className="w-full text-[13px]"><thead><tr className="text-mute text-xs text-left"><th></th><th>Player claim</th><th>Merchant record</th></tr></thead><tbody>
          {row("Amount", p.amount > 0 ? inr(p.amount) : "—", c.txn ? inr(c.txn.amount) : "—", c.flags.includes("Amount mismatch"))}
          {row("UTR", p.utr, c.txn?.utr ?? "Not found", !c.txn)}
          {row("Account", acct?.identifier ?? "—", c.txn ? db.accounts.find((a) => a.id === c.txn!.accountId)?.identifier ?? "—" : "—", c.flags.includes("Account mismatch"))}
          {row("Time", dt(p.paymentTs), c.txn ? dt(c.txn.ts) : "—", c.flags.includes("Time mismatch"))}
        </tbody></table>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {c.flags.length ? c.flags.map((f) => <Badge key={f} tone="red"><AlertTriangle size={11} className="mr-1" />{f}</Badge>) : <Badge tone="green"><CheckCircle2 size={11} className="mr-1" />Matches merchant record</Badge>}
        </div>
      </div>

      <div className="card p-4 mb-4">
        <div className="text-xs font-semibold uppercase tracking-wide text-mute mb-1">Player-submitted proof</div>
        <p className="text-xs text-mute mb-2">Supporting evidence only. Screenshots can be edited or generated, so a proof image never verifies a payment. Any risk flag is a prompt for a human check, not a finding.</p>
        {p.proofUrl ? proof ? <img src={proof} alt="Player payment screenshot" className="max-h-64 rounded-lg border border-line" /> : <span className="text-mute">Loading…</span> : <div className="flex items-center gap-2 text-mute"><FileImage size={16} />No screenshot attached</div>}
      </div>

      {p.verifiedAt && <p className="text-xs text-mute mb-3">Verified by {db.admins.find((a) => a.id === p.verifiedBy)?.name} on {dt(p.verifiedAt)}</p>}
      {p.rejectionReason && <p className="text-xs mb-3 text-red-600 dark:text-red-400">Rejected: {p.rejectionReason}</p>}

      {open && (
        <div className="mb-4">
          <label className="label">Note / reason (required to reject; required to verify when proof is flagged)</label>
          <textarea className="input" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} disabled={!canAct} />
          <div className="flex flex-wrap gap-2 mt-3">
            <button className="btn btn-primary" disabled={!canAct || c.blocking} title={c.blocking ? "Resolve flags first" : ""} onClick={() => act("verify", "Payment verified")}>Verify</button>
            <button className="btn btn-danger" disabled={!canAct} onClick={() => act("reject", "Payment rejected")}>Reject</button>
            {p.status !== "under_review" && <button className="btn" disabled={!canAct} onClick={() => act("review", "Marked for review")}>Mark for review</button>}
            <button className="btn" disabled={!canAct} onClick={() => act("flag_proof", p.proofSuspect ? "Proof flag cleared" : "Proof flagged")}>{p.proofSuspect ? "Clear proof flag" : "Flag proof as suspicious"}</button>
          </div>
          {!canAct && <p className="text-xs text-mute mt-2">Your role cannot verify payments.</p>}
          <ErrorText text={err} />
        </div>
      )}

      <div className="text-xs font-semibold uppercase tracking-wide text-mute mb-2">Verification log</div>
      {p.log.length ? p.log.map((l, i) => (
        <div key={i} className="border-t border-line py-2 text-[13px]"><span className="font-medium capitalize">{l.action}</span> by {db.admins.find((a) => a.id === l.adminId)?.name} <span className="text-mute">· {dt(l.ts)}</span>{l.reason && <div className="text-mute">{l.reason}</div>}</div>
      )) : <p className="text-mute">No actions yet.</p>}
    </Overlay>
  );
}

/** Shown for screenshots that came in through chat and have no amount/UTR yet. */
function DetailsForm({ p, canAct }: { p: Payment; canAct: boolean }) {
  const { db, fillPaymentDetails } = useStore();
  const { err, run } = useAct();
  const accounts = db.accounts.filter((a) => a.status === "active");
  const [f, setF] = useState({ m: "", u: "", a: accounts[0]?.id ?? "", t: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) });
  const [busy, setBusy] = useState(false); const [note, setNote] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  const read = async () => {
    if (!supabase || !p.proofUrl) return;
    setBusy(true); setNote("Reading the screenshot…");
    try {
      const chat = p.proofUrl.startsWith("chat-images/");
      const dl = await supabase.storage.from(chat ? "chat-images" : PROOF_BUCKET).download(chat ? p.proofUrl.slice(12) : p.proofUrl);
      if (dl.error) throw new Error(dl.error.message);
      const image = await toOcrImage(dl.data);
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch("/api/read-proof", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token}` }, body: JSON.stringify({ image }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "Could not read the screenshot.");
      const g = parseReceipt(j.lines as string[]);
      const acct = g.upi ? accounts.find((a) => a.identifier.toLowerCase() === g.upi) : undefined;
      setF((x) => ({ m: g.amount ? String(g.amount) : x.m, u: g.utr ?? x.u, a: acct?.id ?? x.a, t: g.time ?? x.t }));
      const got = [g.amount && "amount", g.utr && "UTR", g.time && "time", acct && "account"].filter(Boolean);
      setNote(got.length ? `Filled from the screenshot: ${got.join(", ")}. Check every field against the image before saving.` : "Could not find the details in the screenshot. Enter them by hand.");
    } catch (e) { setNote((e as Error).message); }
    setBusy(false);
  };
  const auto = useRef(false);
  useEffect(() => { if (canAct && !auto.current) { auto.current = true; read(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="card p-4 mb-4 border-orange-500/50">
      <div className="text-xs font-semibold uppercase tracking-wide text-mute mb-1">Screenshot received from chat</div>
      <p className="text-xs text-mute mb-3">The details are read from the screenshot automatically when possible. Confirm them against the image; the panel then checks them against your merchant records. A reading is never proof.</p>
      {canAct ? (
        <form className="grid grid-cols-2 gap-3" onSubmit={(e) => { e.preventDefault();
          run(fillPaymentDetails(p.id, { accountId: f.a, amount: Number(f.m), utr: f.u, paymentTs: new Date(f.t).toISOString() }), "Details saved and checked"); }}>
          <label><span className="label">Amount (₹)</span><input type="number" min="1" step="0.01" className="input" value={f.m} onChange={set("m")} required /></label>
          <label><span className="label">UTR / reference</span><input className="input font-mono" value={f.u} onChange={set("u")} required minLength={6} maxLength={40} /></label>
          <label><span className="label">Payment account</span><select className="input" value={f.a} onChange={set("a")} required>{abc(accounts).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
          <label><span className="label">Time on screenshot (IST)</span><input type="datetime-local" className="input" value={f.t} onChange={set("t")} required /></label>
          <div className="col-span-2 flex gap-2 items-center">
            <button className="btn btn-primary">Save and check</button>
            {supabase && <button type="button" className="btn" disabled={busy} onClick={read}>{busy ? "Reading…" : "Read screenshot again"}</button>}
          </div>
          {note && <p className="col-span-2 text-xs text-mute" role="status">{note}</p>}
          <div className="col-span-2"><ErrorText text={err} /></div>
        </form>
      ) : <p className="text-mute">Your role cannot enter payment details.</p>}
    </div>
  );
}
