"use client";
import { Fragment, useCallback, useEffect, useState } from "react";
import { Copy, Plus } from "lucide-react";
import { Badge, Card, Confirm, Empty, ErrorText, Field, Overlay, PageHeader, Stat, Table, useOnDataChange } from "@/components/ui";
import { useStore } from "@/lib/store";
import { DeleteRecord } from "@/components/DeleteRecord";
import { money, sumMoney } from "@/lib/calc";
import { PROOF_BUCKET, supabase } from "@/lib/supabase";
import { ago, dt, inr, abc } from "@/lib/format";

interface Cashout { id: string; player_id: string | null; display_name: string; clubgg_username: string | null; upi_id: string; amount: number; status: "open" | "hold" | "cancelled"; note: string | null; created_at: string }
interface Pay { id: string; cashout_id: string; kind: "payout" | "buyin" | "self"; amount: number; from_player_id: string | null; reference: string | null; proof_path: string | null; created_by: string | null; created_at: string; voided_at: string | null; void_reason: string | null; receiver_status?: "pending" | "confirmed" | "disputed" | null; receiver_note?: string | null }

export default function CashoutPage() {
  const { db, live, allowed, role, notify } = useStore();
  const [cos, setCos] = useState<Cashout[]>([]); const [pays, setPays] = useState<Pay[]>([]);
  const [filter, setFilter] = useState<"open" | "done" | "all">("open");
  const [adding, setAdding] = useState(false); const [payFor, setPayFor] = useState<Cashout | null>(null);
  const [open, setOpen] = useState<string | null>(null); const [voiding, setVoiding] = useState<Pay | null>(null); const [reason, setReason] = useState("");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    if (!supabase) return;
    const [a, b] = await Promise.all([
      supabase.from("cashouts").select("*").order("created_at", { ascending: false }).limit(500),
      supabase.from("cashout_payments").select("*").order("created_at", { ascending: false }).limit(2000),
    ]);
    if (a.error || b.error) { setErr((a.error ?? b.error)!.message); return; }
    setCos((a.data ?? []).map((c) => ({ ...c, amount: Number(c.amount) })) as Cashout[]);
    setPays((b.data ?? []).map((p) => ({ ...p, amount: Number(p.amount) })) as Pay[]);
    setLoaded(true);
  }, []);
  useOnDataChange(load);

  // Live: Supabase pushes every change; the 30s refresh is only a safety net.
  useEffect(() => {
    if (!supabase) return;
    load();
    const ch = supabase.channel("cashout-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "cashouts" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "cashout_payments" }, load).subscribe();
    const t = setInterval(load, 30000);
    return () => { clearInterval(t); supabase!.removeChannel(ch); };
  }, [load]);

  if (!live) return <><PageHeader title="Cashout" /><Card><Empty text="Cashout is available once the app is connected to Supabase." /></Card></>;
  if (!allowed("support")) return <><PageHeader title="Cashout" /><Card><Empty text="Your role cannot use this page." /></Card></>;

  const paidOf = (id: string) => sumMoney(pays.filter((p) => p.cashout_id === id && !p.voided_at).map((p) => p.amount));
  const rows = cos.map((c) => { const paid = paidOf(c.id); const pending = Math.max(0, money(c.amount - paid)); return { c, paid, pending, done: c.status === "open" && pending <= 0 }; });
  const shown = rows.filter((r) => filter === "all" || (filter === "done" ? r.done || r.c.status === "cancelled" : !r.done && r.c.status !== "cancelled"));
  const pendingTotal = sumMoney(rows.filter((r) => !r.done && r.c.status === "open").map((r) => r.pending));
  const holdTotal = sumMoney(rows.filter((r) => r.c.status === "hold").map((r) => r.pending));
  const who = (id: string | null) => db.players.find((p) => p.id === id)?.name ?? "—";
  const copy = (v: string) => navigator.clipboard?.writeText(v).then(() => notify("Copied"));

  const setStatus = async (c: Cashout, status: Cashout["status"]) => {
    const { error } = await supabase!.from("cashouts").update({ status }).eq("id", c.id);
    if (error) setErr(error.message); else { setErr(""); await load(); }
  };
  const viewProof = async (path: string) => {
    const { data } = await supabase!.storage.from(PROOF_BUCKET).createSignedUrl(path, 600);
    if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener"); else setErr("Could not open the screenshot.");
  };

  const addCashout = async (f: FormData) => {
    setBusy(true); setErr("");
    const playerId = String(f.get("player") || "") || null;
    const name = String(f.get("name") || "").trim() || db.players.find((p) => p.id === playerId)?.name || "";
    const { error } = await supabase!.from("cashouts").insert({ player_id: playerId, display_name: name, clubgg_username: String(f.get("clubgg") || "").trim() || null, upi_id: String(f.get("upi") || "").trim(), amount: Number(f.get("amount")), note: String(f.get("note") || "").trim() || null });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    setAdding(false); notify("Cashout added"); await load();
  };
  const addPayment = async (c: Cashout, f: FormData) => {
    setBusy(true); setErr("");
    try {
      const file = f.get("proof") as File | null; let proof: string | null = null;
      if (file?.size) {
        if (file.size > 2097152 || !["image/png", "image/jpeg", "image/webp"].includes(file.type)) throw new Error("Screenshot must be PNG/JPEG/WebP up to 2 MB.");
        proof = `cashout/${crypto.randomUUID()}.${file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg"}`;
        const up = await supabase!.storage.from(PROOF_BUCKET).upload(proof, file, { contentType: file.type });
        if (up.error) throw new Error("Upload failed: " + up.error.message);
      }
      const kind = String(f.get("kind"));
      const { error } = await supabase!.from("cashout_payments").insert({ cashout_id: c.id, kind, amount: Number(f.get("amount")), from_player_id: kind === "buyin" ? String(f.get("from") || "") || null : null, reference: String(f.get("ref") || "").trim() || null, proof_path: proof });
      if (error) throw new Error(error.message);
      setPayFor(null); notify("Payment recorded"); await load();
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  const doVoid = async (p: Pay) => {
    if (!reason.trim()) return "A reason is required.";
    const { error } = await supabase!.from("cashout_payments").update({ voided_at: new Date().toISOString(), void_reason: reason.trim() }).eq("id", p.id);
    if (error) return error.message;
    setReason(""); notify("Payment voided"); await load();
  };

  return (
    <>
      <PageHeader title="Cashout" desc="Live cashout list. Pending = amount − payments received. Buy-ins paid straight to a cashout UPI count toward it."
        actions={<button className="btn btn-primary" onClick={() => { setErr(""); setAdding(true); }}><Plus size={14} />Add cashout</button>} />
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4 mb-4">
        <Stat label="Pending to pay out" value={loaded ? inr(pendingTotal) : "…"} tone="text-brand" hint="Money we still have to send" />
        <Stat label="On hold" value={loaded ? inr(holdTotal) : "…"} hint="Cashouts we paused for now" />
        <Stat label="Open cashouts" value={rows.filter((r) => !r.done && r.c.status === "open").length} hint="Cashouts not fully paid yet" />
        <Stat label="Done" value={rows.filter((r) => r.done).length} hint="Cashouts fully paid" />
      </div>
      <ErrorText text={err} />
      <Card pad={false}>
        <div className="p-3 flex gap-2">{(["open", "done", "all"] as const).map((x) => <button key={x} className={`btn ${filter === x ? "btn-primary" : ""}`} onClick={() => setFilter(x)}>{x === "open" ? "Open" : x === "done" ? "Done" : "All"}</button>)}</div>
        {shown.length === 0 ? <Empty text={loaded ? "No cashouts here." : "Loading…"} /> : (
          <div className="overflow-x-auto"><table className="w-full">
            <thead><tr>{["Who", "ClubGG", "UPI", "Amount", "Paid", "Pending", "Status", "Added", ""].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
            <tbody>{shown.map(({ c, paid, pending, done }) => (
              <Fragment key={c.id}>
                <tr className="hover:bg-[rgb(var(--rim)/calc(var(--hi-a)*.35))]">
                  <td className="td font-medium">{c.display_name}{c.note && <div className="text-xs text-mute font-normal">{c.note}</div>}</td>
                  <td className="td">{c.clubgg_username || "—"}</td>
                  <td className="td"><span className="inline-flex items-center gap-1.5 font-mono text-xs">{c.upi_id}<button aria-label="Copy UPI" onClick={() => copy(c.upi_id)}><Copy size={12} /></button></span></td>
                  <td className="td tabular-nums">{inr(c.amount)}</td>
                  <td className="td tabular-nums">{inr(paid)}</td>
                  <td className="td tabular-nums font-semibold">{inr(pending)}
                    <div className="h-1.5 w-20 bg-panel2 rounded mt-1"><div className="h-1.5 rounded bg-brand" style={{ width: `${Math.min(100, (paid / c.amount) * 100)}%` }} /></div></td>
                  <td className="td">{c.status === "cancelled" ? <Badge tone="gray">Cancelled</Badge> : done ? <Badge tone="green">Paid</Badge> : c.status === "hold" ? <Badge tone="violet">Hold</Badge> : <Badge tone="amber">Pending</Badge>}
                    {pays.some((p) => p.cashout_id === c.id && !p.voided_at && p.receiver_status === "disputed") && <div className="mt-1"><Badge tone="red">Player says not received</Badge></div>}</td>
                  <td className="td text-mute text-xs">{ago(c.created_at)}</td>
                  <td className="td"><span className="flex gap-1 flex-wrap">
                    {c.status !== "cancelled" && !done && <button className="btn btn-primary" onClick={() => { setErr(""); setPayFor(c); }}>Add payment</button>}
                    {c.status === "open" && !done && <button className="btn" onClick={() => setStatus(c, "hold")}>Hold</button>}
                    {c.status === "hold" && <button className="btn" onClick={() => setStatus(c, "open")}>Resume</button>}
                    {c.status !== "cancelled" && paid === 0 && <button className="btn btn-danger" onClick={() => setStatus(c, "cancelled")}>Cancel</button>}
                    <button className="btn" onClick={() => setOpen(open === c.id ? null : c.id)}>{open === c.id ? "Hide" : "Details"}</button>
                  </span></td>
                </tr>
                {open === c.id && <tr><td colSpan={9} className="td bg-[rgb(var(--panel2)/.3)]">
                  {pays.filter((p) => p.cashout_id === c.id).length === 0 ? <span className="text-mute">No payments yet.</span> : (
                    <Table head={["When", "Type", "Amount", "From", "Reference", "Receiver check", "Screenshot", "By", "", ""]} rows={pays.filter((p) => p.cashout_id === c.id).map((p) => [
                      dt(p.created_at), p.kind === "payout" ? "Paid on our UPI" : p.kind === "self" ? "Self cashout" : "Paid on player's UPI", <span key="a" className={p.voided_at ? "line-through text-mute" : ""}>{inr(p.amount)}</span>,
                      p.kind === "buyin" ? who(p.from_player_id) : "—", p.reference || "—",
                      p.receiver_status === "confirmed" ? <Badge key="r" tone="green">Confirmed by player</Badge>
                        : p.receiver_status === "disputed" ? <span key="r"><Badge tone="red">Not received</Badge>{p.receiver_note && <div className="text-xs text-mute mt-1 whitespace-normal">"{p.receiver_note}"</div>}</span>
                        : p.receiver_status === "pending" ? (Date.now() - new Date(p.created_at).getTime() > 864e5 ? <Badge key="r" tone="green">Confirmed (no reply in 24h)</Badge> : <Badge key="r" tone="gray">Waiting (auto in 24h)</Badge>) : "—",
                      p.proof_path ? <button key="s" className="btn" onClick={() => viewProof(p.proof_path!)}>View</button> : "—",
                      db.admins.find((a) => a.id === p.created_by)?.name ?? (p.kind === "buyin" && !p.created_by ? "Player" : "—"),
                      p.voided_at ? <Badge key="v" tone="gray">Voided: {p.void_reason}</Badge> : role === "admin" ? <button key="v" className="btn btn-danger" onClick={() => { setReason(""); setVoiding(p); }}>Void</button> : "", <DeleteRecord key="x" table="cashout_payments" id={p.id} what="cashout payment" onDone={load} />])} />)}
                </td></tr>}
              </Fragment>
            ))}</tbody></table></div>
        )}
      </Card>

      {adding && (
        <Overlay title="Add cashout" onClose={() => setAdding(false)} wide>
          <form className="grid grid-cols-2 gap-3" onSubmit={(e) => { e.preventDefault(); addCashout(new FormData(e.currentTarget)); }}>
            <Field label="Player (optional)"><select name="player" className="input"><option value="">Not a registered player</option>{abc(db.players).map((p) => <option key={p.id} value={p.id}>{p.name} · {p.code}</option>)}</select></Field>
            <Field label="Name (if no player)"><input name="name" className="input" /></Field>
            <Field label="ClubGG username"><input name="clubgg" className="input" /></Field>
            <Field label="UPI ID"><input name="upi" className="input font-mono" required /></Field>
            <Field label="Amount (₹)"><input name="amount" type="number" min="1" step="0.01" className="input" required /></Field>
            <Field label="Note"><input name="note" className="input" placeholder="Optional note" /></Field>
            <div className="col-span-2 flex justify-end gap-2"><button type="button" className="btn" onClick={() => setAdding(false)}>Cancel</button><button className="btn btn-primary" disabled={busy}>Add cashout</button></div>
            <div className="col-span-2"><ErrorText text={err} /></div>
          </form>
        </Overlay>
      )}
      {payFor && (() => { const left = Math.max(0, payFor.amount - paidOf(payFor.id)); return (
        <Overlay title={`Payment for ${payFor.display_name}`} onClose={() => setPayFor(null)} wide>
          <p className="text-mute mb-3">Pending {inr(left)} of {inr(payFor.amount)} · UPI <span className="font-mono">{payFor.upi_id}</span></p>
          <form className="grid grid-cols-2 gap-3" onSubmit={(e) => { e.preventDefault(); addPayment(payFor, new FormData(e.currentTarget)); }}>
            <Field label="Type"><select name="kind" className="input"><option value="payout">Paid on our UPI</option><option value="buyin">Paid on player's UPI (by another player)</option><option value="self">Self cashout (player took it themselves)</option></select></Field>
            <Field label="Amount (₹)"><input name="amount" type="number" min="1" max={left} step="0.01" defaultValue={left} className="input" required /></Field>
            <Field label="Paying player (for buy-in)"><select name="from" className="input"><option value="">—</option>{abc(db.players).map((p) => <option key={p.id} value={p.id}>{p.name} · {p.code}</option>)}</select></Field>
            <Field label="UTR / reference (optional)"><input name="ref" className="input font-mono" /></Field>
            <Field label="Screenshot (optional)" span><input name="proof" type="file" accept="image/png,image/jpeg,image/webp" className="input !py-1" /></Field>
            <div className="col-span-2 flex justify-end gap-2"><button type="button" className="btn" onClick={() => setPayFor(null)}>Cancel</button><button className="btn btn-primary" disabled={busy}>Record payment</button></div>
            <div className="col-span-2"><ErrorText text={err} /></div>
          </form>
        </Overlay>); })()}
      {voiding && (
        <Confirm title="Void this payment?" confirm="Void payment" danger onClose={() => setVoiding(null)}
          body={<><p>This adds {inr(voiding.amount)} back to the pending amount. The record stays visible, struck through.</p><textarea className="input mt-3" rows={2} placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason" /></>}
          onConfirm={() => { if (!reason.trim()) return "A reason is required."; doVoid(voiding); }} />
      )}
    </>
  );
}
