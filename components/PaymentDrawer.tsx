"use client";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, CheckCircle2, Clock, FileImage, X } from "lucide-react";
import { ErrorText, Overlay, Status, useAct } from "./ui";
import { useStore } from "@/lib/store";
import { checkPayment } from "@/lib/logic";
import { dt, inr, abc } from "@/lib/format";
import { useProofUrl } from "./useProof";
import { supabase } from "@/lib/supabase";
import { readScreenshot } from "@/lib/autoRead";
import type { Payment } from "@/lib/types";

type Details = { accountId: string; amount: number; utr: string; paymentTs: string; paidTo?: string };

/**
 * One payment: the player's screenshot, its details, and two buttons. Accept counts it right away; the day's bank
 * statement upload confirms it later (or lists it as "not in bank statement"). Reject needs a reason.
 */
export function PaymentDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { db, acceptPayment, decidePayment, allowed } = useStore();
  const { err, run, setErr } = useAct();
  const [rejecting, setRejecting] = useState(false); const [reason, setReason] = useState("");
  const p = db.payments.find((x) => x.id === id);
  const proof = useProofUrl(p?.proofUrl ?? null);
  if (!p) return null;
  const pl = db.players.find((x) => x.id === p.playerId);
  const acct = db.accounts.find((a) => a.id === p.accountId);
  const c = checkPayment(db, p);
  const open = !["verified", "rejected"].includes(p.status);
  const canAct = allowed("verify_payment");
  const needsDetails = c.flags.includes("Details needed");
  const linked = db.merchant.some((t) => t.usedBy === p.id);
  const exact = c.txn && !c.flags.some((f) => ["Amount mismatch", "Account mismatch", "Time mismatch"].includes(f));
  const dupe = c.flags.includes("Duplicate UTR") || c.flags.includes("Already used transaction");

  const accept = (x?: Details) => run(acceptPayment(p.id, x), "Payment accepted");
  const reject = () => { if (!reason.trim()) { setErr("Write the reason for rejecting."); return; } run(decidePayment(p.id, "reject", reason), "Payment rejected", () => { setReason(""); setRejecting(false); }); };

  // Where the money stands against the bank records, in one line.
  const p2p = !acct && !!p.paidTo;
  const bank = p.status === "rejected" ? null
    : p2p ? { tone: "wait", icon: Clock, text: p.status === "verified" ? "Player-to-player payment, accepted after confirming with the players. No bank statement check." : "Player-to-player payment (not our UPI). Confirm with both players, then Accept or Reject. No bank statement check." }
    : linked ? { tone: "ok", icon: CheckCircle2, text: "Confirmed: found in the bank statement." }
    : dupe ? { tone: "bad", icon: AlertTriangle, text: "This UTR is already used by another payment." }
    : p.status === "verified" && db.merchant.some((t) => t.accountId === p.accountId && t.ts >= p.paymentTs) ? { tone: "bad", icon: AlertTriangle, text: "Not in the bank statement. The uploaded statement covers this time but doesn't have this money. Check with the player." }
    : p.status === "verified" ? { tone: "wait", icon: Clock, text: "Accepted. Not yet found in a bank statement; it is checked when the day's statement is uploaded." }
    : exact ? { tone: "ok", icon: CheckCircle2, text: "Found in the bank records." }
    : c.txn ? { tone: "bad", icon: AlertTriangle, text: `A bank record has this UTR but the ${c.flags.filter((f) => f.endsWith("mismatch")).map((f) => f.replace(" mismatch", "").toLowerCase()).join(", ")} doesn't match.` }
    : needsDetails ? null
    : { tone: "wait", icon: Clock, text: "Not in the bank records yet. It is checked when the day's statement is uploaded. You can't accept it until then, but you can reject it." };
  const toneCls = { ok: "text-emerald-700 dark:text-emerald-300 bg-emerald-500/10", bad: "text-red-700 dark:text-red-300 bg-red-500/10", wait: "text-mute bg-[rgb(var(--panel2)/.5)]" } as const;

  return (
    <Overlay side title={`Payment ${p.code}`} onClose={onClose}>
      <div className="flex items-center gap-2 mb-4 flex-wrap"><Status s={p.status} /><span className="font-semibold">{pl?.name ?? "—"}</span><span className="text-mute">{pl?.code}</span></div>

      <div className="mb-4">
        {p.proofUrl ? proof ? <a href={proof} target="_blank" rel="noreferrer"><img src={proof} alt="Player's payment screenshot" className="max-h-80 w-auto rounded-2xl border border-line" /></a> : <div className="skeleton h-64 w-48" aria-label="Loading screenshot" />
          : <div className="flex items-center gap-2 text-mute"><FileImage size={16} aria-hidden />No screenshot attached</div>}
      </div>

      {needsDetails && open ? (
        <DetailsForm key={p.id} p={p} canAct={canAct} onAccept={accept} onReject={() => { setErr(""); setRejecting(true); }} />
      ) : (
        <dl className="card p-4 mb-4 grid grid-cols-2 gap-3 text-[14px]">
          <div><dt className="text-xs text-mute">Amount</dt><dd className="font-display font-semibold text-[20px] tabular-nums">{p.amount > 0 ? inr(p.amount) : "—"}</dd></div>
          <div><dt className="text-xs text-mute">UTR</dt><dd className="font-mono break-all">{p.utr || "—"}</dd></div>
          <div><dt className="text-xs text-mute">Paid to</dt><dd>{p.paidTo || acct?.name || "—"}{p.paidTo && <span className={`block text-xs ${acct ? "text-mute" : "text-red-600 dark:text-red-400"}`}>{acct ? `Our account: ${acct.name}` : "Not our account"}</span>}</dd></div>
          <div><dt className="text-xs text-mute">Time</dt><dd>{dt(p.paymentTs)}</dd></div>
        </dl>
      )}

      {bank && <p className={`flex items-start gap-2 rounded-xl px-3 py-2.5 mb-4 text-[13.5px] ${toneCls[bank.tone as keyof typeof toneCls]}`}><bank.icon size={16} className="mt-0.5 shrink-0" aria-hidden />{bank.text}</p>}

      {p.status === "verified" && <p className="text-[13px] text-mute mb-3">Accepted by {db.admins.find((a) => a.id === p.verifiedBy)?.name ?? "—"} · {p.verifiedAt ? dt(p.verifiedAt) : ""}</p>}
      {p.status === "rejected" && <p className="text-[13px] mb-3 text-red-600 dark:text-red-400">Rejected: {p.rejectionReason}</p>}

      {open && canAct && !needsDetails && !rejecting && (
        <div className="grid grid-cols-2 gap-2 mb-2">
          <button className="btn !h-12 !text-[15px] !bg-emerald-600 !border-emerald-600 !text-white" disabled={dupe || (!p2p && !exact)} title={dupe ? "This UTR is already used" : !p2p && !exact ? "Not in the bank records yet" : ""} onClick={() => accept()}><Check size={17} aria-hidden />Accept</button>
          <button className="btn btn-danger !h-12 !text-[15px]" onClick={() => { setErr(""); setRejecting(true); }}><X size={17} aria-hidden />Reject</button>
        </div>
      )}
      {open && canAct && rejecting && (
        <div className="card p-4 mb-2 grid gap-3">
          <label><span className="label">Why are you rejecting it?</span><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Write the reason" autoFocus /></label>
          <div className="flex justify-end gap-2"><button className="btn" onClick={() => setRejecting(false)}>Cancel</button><button className="btn btn-danger" onClick={reject}>Reject payment</button></div>
        </div>
      )}
      {!canAct && open && <p className="text-xs text-mute">Your role cannot accept or reject payments.</p>}
      <ErrorText text={err} />

      {p.log.length > 0 && (<>
        <div className="text-xs font-semibold uppercase tracking-wide text-mute mt-6 mb-2">History</div>
        {p.log.map((l, i) => (
          <div key={i} className="border-t border-line/60 py-2 text-[13px]"><span className="font-medium capitalize">{l.action}</span> by {db.admins.find((a) => a.id === l.adminId)?.name ?? "—"} <span className="text-mute">· {dt(l.ts)}</span>{l.reason && <div className="text-mute">{l.reason}</div>}</div>
        ))}
      </>)}
    </Overlay>
  );
}

/** Screenshot from chat with no details yet: the reading fills them in; check them and Accept or Reject. */
function DetailsForm({ p, canAct, onAccept, onReject }: { p: Payment; canAct: boolean; onAccept: (x: Details) => void; onReject: () => void }) {
  const { db, fillPaymentDetails } = useStore();
  const { err: saveErr, run: runSave } = useAct();
  const accounts = db.accounts.filter((a) => a.status === "active");
  const [paidTo, setPaidTo] = useState(""); const [ours, setOurs] = useState(true);
  const [f, setF] = useState({ m: "", u: "", a: "", t: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) });
  const [busy, setBusy] = useState(false); const [note, setNote] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  // Usually instant: the panel already read this screenshot in the background when it arrived (lib/autoRead).
  const read = async (again = false) => {
    if (!p.proofUrl) return;
    setBusy(true); setNote("Reading the screenshot…");
    try {
      const g = await readScreenshot(p, accounts, again);
      setF((x) => ({ m: g.amount ? String(g.amount) : x.m, u: g.utr ?? x.u, a: g.accountId ?? x.a, t: g.time ?? x.t }));
      setPaidTo(g.paidTo ?? ""); setOurs(!!g.ours || !g.paidTo);
      setNote((g.found.length ? "Filled from the screenshot. Check it against the image." : "Couldn't read the details. Enter them from the screenshot.")
        + (g.paidTo && !g.ours ? ` Not our UPI: a player-to-player payment. Confirm with both players, then Accept or Reject.` : ""));
    } catch (e) { setNote((e as Error).message); }
    setBusy(false);
  };
  const auto = useRef(false);
  useEffect(() => { if (canAct && !auto.current) { auto.current = true; read(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!canAct) return <p className="text-mute mb-4">Your role cannot accept or reject payments.</p>;
  const details = (): Details => ({ accountId: f.a, amount: Number(f.m), utr: f.u, paymentTs: f.t && !isNaN(+new Date(f.t)) ? new Date(f.t).toISOString() : "", paidTo: paidTo || undefined });
  const chk = f.a && f.u && Number(f.m) > 0 && f.t ? checkPayment(db, { ...p, ...details() }) : null;
  const inBank = !!chk?.txn && !chk.flags.some((x) => ["Amount mismatch", "Account mismatch", "Time mismatch"].includes(x));
  const wait = !!f.a && !inBank; // our bank, money not in the records yet
  return (
    <form className="card p-4 mb-4 grid grid-cols-2 gap-3" onSubmit={(e) => { e.preventDefault(); if (wait) runSave(fillPaymentDetails(p.id, details()), "Details saved. Accept once the statement shows this money."); else onAccept(details()); }}>
      <label><span className="label">Amount (₹)</span><input type="number" inputMode="decimal" min="1" step="0.01" className="input" value={f.m} onChange={set("m")} required /></label>
      <label><span className="label">UTR</span><input className="input font-mono" value={f.u} onChange={set("u")} required minLength={6} maxLength={40} /></label>
      <div className="col-span-2"><span className="label">Paid to (from screenshot)</span><div className={`input flex items-center ${ours ? "" : "!text-red-600 dark:!text-red-400"}`}>{paidTo || <span className="text-mute">Not read</span>}{!ours && " · player to player"}</div></div>
      <label><span className="label">Our account</span><select className="input" value={f.a} onChange={set("a")} required={ours}><option value="">{ours ? "Choose account…" : "None (player to player)"}</option>{abc(accounts).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
      <label><span className="label">Time (IST)</span><input type="datetime-local" className="input" value={f.t} onChange={set("t")} required /></label>
      <p className="col-span-2 text-xs text-mute" role="status">{note || " "}{supabase && <button type="button" className="ml-2 underline" disabled={busy} onClick={() => read(true)}>{busy ? "Reading…" : "Read again"}</button>}</p>
      {wait && <p className="col-span-2 text-[13px] text-mute">Not in the bank records yet. It is checked when the day's statement is uploaded. You can't accept it until then, but you can reject it.</p>}
      <button className={wait ? "btn !h-12 !text-[15px]" : "btn !h-12 !text-[15px] !bg-emerald-600 !border-emerald-600 !text-white"}><Check size={17} aria-hidden />{wait ? "Save details" : "Accept"}</button>
      <button type="button" className="btn btn-danger !h-12 !text-[15px]" onClick={onReject}><X size={17} aria-hidden />Reject</button>
      <div className="col-span-2"><ErrorText text={saveErr} /></div>
    </form>
  );
}
