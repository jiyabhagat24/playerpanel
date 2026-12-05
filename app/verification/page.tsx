"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { SHOW_VERIFICATION } from "@/lib/features";
import { AlertTriangle, CheckCircle2, Plus } from "lucide-react";
import { Badge, Card, Empty, ErrorText, Field, Overlay, PageHeader, Status, Table, useAct } from "@/components/ui";
import { PaymentDrawer } from "@/components/PaymentDrawer";
import { useStore } from "@/lib/store";
import StatementImport from "@/components/StatementImport";
import { DeleteRecord } from "@/components/DeleteRecord";
import { checkPayment } from "@/lib/logic";
import { ago, dt, inr, mask, abc } from "@/lib/format";

/** While Verification is switched off (lib/features.ts), this address sends people to Payments. */
export default function VerificationPage() {
  const router = useRouter();
  useEffect(() => { if (!SHOW_VERIFICATION) router.replace("/payments"); }, [router]);
  return SHOW_VERIFICATION ? <Verification /> : null;
}

function Verification() {
  const { db, allowed, addMerchantTxn } = useStore();
  const { err, run, setErr } = useAct();
  const [open, setOpen] = useState<string | null>(null); const [adding, setAdding] = useState(false);
  const queue = db.payments.filter((p) => ["pending", "under_review", "mismatch", "duplicate"].includes(p.status));
  const local = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const nm = (id: string) => db.players.find((p) => p.id === id);
  // Accepted, but a statement covering that time (same account) was uploaded and this money isn't in it.
  const linked = new Set(db.merchant.map((t) => t.usedBy).filter(Boolean));
  const lastTs: Record<string, string> = {};
  for (const t of db.merchant) if (!lastTs[t.accountId] || t.ts > lastTs[t.accountId]) lastTs[t.accountId] = t.ts;
  const missing = db.payments.filter((p) => p.status === "verified" && !linked.has(p.id) && lastTs[p.accountId] && p.paymentTs <= lastTs[p.accountId]);

  return (
    <>
      <PageHeader title="Verification" desc="Check each screenshot and tap Accept or Reject. Upload the day's statement to confirm accepted payments."
        actions={allowed("merchant_records") && <><StatementImport /><button className="btn btn-primary" onClick={() => { setErr(""); setAdding(true); }}><Plus size={14} />Add bank record</button></>} />
      {missing.length > 0 && (
        <div className="card p-4 mb-6 border-red-500/40 bg-red-500/5">
          <div className="flex items-center gap-2 font-semibold text-red-700 dark:text-red-300 mb-2"><AlertTriangle size={16} aria-hidden />Not in bank statement ({missing.length})</div>
          <p className="text-[13px] text-mute mb-3">These were accepted, but the uploaded statement doesn't have this money. Check with the player.</p>
          <div className="grid gap-1">
            {missing.map((p) => (
              <button key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-left text-[14px] rounded-xl px-3 py-2 hover:bg-red-500/10" onClick={() => setOpen(p.id)}>
                <span className="font-semibold">{nm(p.playerId)?.name}</span><span className="tabular-nums">{inr(p.amount)}</span>
                <span className="font-mono text-mute">{p.utr}</span><span className="text-mute">{dt(p.paymentTs)}</span><span className="text-mute">{p.code}</span>
              </button>))}
          </div>
        </div>
      )}
      <div className="grid gap-3 mb-6">
        {queue.length === 0 && <Card><Empty text="The verification queue is clear." /></Card>}
        {queue.map((p) => {
          const c = checkPayment(db, p);
          return (
            <div key={p.id} className="card p-4 grid gap-4 lg:grid-cols-[1.2fr_1fr_1fr_auto] items-center">
              <div><div className="font-semibold">{nm(p.playerId)?.name} <span className="text-mute font-normal">· {nm(p.playerId)?.code}</span></div>
                <div className="text-2xl font-semibold tabular-nums mt-0.5">{p.amount > 0 ? inr(p.amount) : <span className="text-amber-600 dark:text-amber-300">Amount needed</span>}</div>
                <div className="text-xs text-mute mt-0.5">{db.accounts.find((a) => a.id === p.accountId)?.identifier} · <span className="font-mono">{mask(p.utr)}</span> · {ago(p.createdAt)}</div></div>
              <div><div className="text-xs font-semibold uppercase tracking-wide text-mute mb-1">Player proof</div>
                {p.proofUrl ? <span className="text-mute">Attached · open to view</span> : <span className="text-mute">No screenshot</span>}
                <div className="text-[11px] text-mute mt-1">Evidence only</div></div>
              <div><div className="text-xs font-semibold uppercase tracking-wide text-mute mb-1">Actual transaction</div>
                {c.txn ? <div className="text-[13px]">{inr(c.txn.amount)}<br /><span className="text-mute">{dt(c.txn.ts)}</span></div> : <span className="text-red-600 dark:text-red-400">No matching record</span>}</div>
              <div className="flex flex-col items-start gap-2 lg:items-end">
                <Status s={p.status} />
                <div className="flex flex-wrap gap-1 lg:justify-end max-w-[260px]">
                  {c.flags.length ? c.flags.map((f) => <Badge key={f} tone="red"><AlertTriangle size={11} className="mr-1" />{f}</Badge>) : <Badge tone="green"><CheckCircle2 size={11} className="mr-1" />Matches</Badge>}
                </div>
                <button className="btn btn-primary" onClick={() => setOpen(p.id)}>Open</button>
              </div>
            </div>
          );
        })}
      </div>
      <Card title="Bank records (money actually received)" sub="Every payment that really reached our UPI accounts, from the uploaded statement. If a payment is not here, the money did not arrive." pad={false}>
        <Table head={["UTR", "Amount", "Account", "Time", "Used by", ""]} rows={db.merchant.map((t) => [
          <span key="u" className="font-mono">{t.utr}</span>, inr(t.amount), db.accounts.find((a) => a.id === t.accountId)?.identifier, dt(t.ts),
          t.usedBy ? db.payments.find((p) => p.id === t.usedBy)?.code : <span key="n" className="text-mute">Unused</span>, <DeleteRecord key="x" table="merchant_transactions" id={t.id} what="bank record" />])} />
      </Card>
      {open && <PaymentDrawer id={open} onClose={() => setOpen(null)} />}
      {adding && (
        <Overlay title="Add bank record" onClose={() => setAdding(false)}>
          <form className="grid grid-cols-2 gap-3" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget);
            run(addMerchantTxn({ accountId: String(f.get("a")), utr: String(f.get("u")), amount: Number(f.get("m")), ts: new Date(String(f.get("t"))).toISOString() }), "Bank record saved", () => setAdding(false)); }}>
            <Field label="UTR" span><input name="u" className="input font-mono" required minLength={6} /></Field>
            <Field label="Amount (₹)"><input name="m" type="number" min="1" step="0.01" className="input" required /></Field>
            <Field label="Account"><select name="a" className="input">{abc(db.accounts).map((a) => <option key={a.id} value={a.id}>{a.identifier}</option>)}</select></Field>
            <Field label="Time (IST)" span><input name="t" type="datetime-local" defaultValue={local} className="input" required /></Field>
            <div className="col-span-2 flex justify-end gap-2"><button type="button" className="btn" onClick={() => setAdding(false)}>Cancel</button><button className="btn btn-primary">Save</button></div>
            <div className="col-span-2"><ErrorText text={err} /></div>
          </form>
        </Overlay>
      )}
    </>
  );
}
