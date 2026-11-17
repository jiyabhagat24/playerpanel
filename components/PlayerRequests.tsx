"use client";
import { useCallback, useEffect, useState } from "react";
import { Card, Confirm, Status, Table, useOnDataChange } from "@/components/ui";
import { useStore } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import { ago, abc } from "@/lib/format";

interface Req { id: string; email: string; name: string; instagram_username: string; phone: string | null; clubgg_id: string | null; status: string; reject_reason: string | null; created_at: string }

export function PlayerRequests() {
  const { live, allowed, db, refresh, notify } = useStore();
  const [rows, setRows] = useState<Req[]>([]);
  const [busy, setBusy] = useState(false);
  const [rej, setRej] = useState<Req | null>(null);
  const [reason, setReason] = useState("");
  const [link, setLink] = useState<Record<string, string>>({});
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    if (!supabase) return;
    const { data, error } = await supabase.from("player_signups").select("*").order("created_at", { ascending: false }).limit(200);
    if (error) setErr(error.message); else setRows((data ?? []) as Req[]);
  }, []);
  // Stay in step with the sidebar badge: reload when its count changes, every 15s while visible, and on returning to the tab.
  const { pendingSignups } = useStore();
  useEffect(() => { load(); }, [load, pendingSignups]);
  useOnDataChange(load);
  useEffect(() => {
    const tick = () => { if (!document.hidden) load(); };
    const t = setInterval(tick, 15000);
    window.addEventListener("focus", tick); document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(t); window.removeEventListener("focus", tick); document.removeEventListener("visibilitychange", tick); };
  }, [load]);

  if (!live || !allowed("manage_players")) return null;

  const approve = async (r: Req) => {
    setBusy(true); setErr("");
    const { error } = await supabase!.rpc("approve_player_signup", { p_signup: r.id, p_existing: (link[r.id] ?? guess(r)) || null });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    notify(`${r.name} approved. They can sign in now.`);
    await Promise.all([load(), refresh()]);
  };
  const reject = async (r: Req) => {
    const { error } = await supabase!.rpc("reject_player_signup", { p_signup: r.id, p_reason: reason });
    if (error) return error.message;
    notify("Request rejected"); setReason(""); await Promise.all([load(), refresh()]);
  };

  const pending = rows.filter((r) => r.status === "pending");
  const done = rows.filter((r) => r.status === "rejected");
  const DAY30 = 30 * 864e5;
  const unlinked = db.players.filter((p) => !p.hasLogin && (!p.deletedAt || Date.now() - new Date(p.deletedAt).getTime() < DAY30));
  // Pre-select a recently deleted player whose ClubGG Name or Instagram matches the new request, so their old data is restored.
  const guess = (r: Req) => unlinked.find((p) => p.deletedAt && ((r.clubgg_id && p.clubggId === r.clubgg_id) || p.instagram.toLowerCase() === r.instagram_username.toLowerCase()))?.id ?? "";

  return (
    <div className="mb-4">
      {err && <p role="alert" className="text-red-600 dark:text-red-400 mb-3">{err}</p>}
      <Card title={`Waiting for approval (${pending.length})`} pad={false}>
        <Table head={["Name", "Instagram", "Phone", "Email", "ClubGG Name", "Requested", "Link to existing player", ""]} empty="No requests waiting."
          rows={pending.map((r) => [
            <span key="n" className="font-medium">{r.name}</span>, "@" + r.instagram_username, r.phone || "—", r.email, r.clubgg_id || "—", ago(r.created_at),
            <select key="l" className="input !w-auto" value={link[r.id] ?? guess(r)} onChange={(e) => setLink({ ...link, [r.id]: e.target.value })} aria-label="Link to existing player">
              <option value="">Create new player</option>{abc(unlinked).map((p) => <option key={p.id} value={p.id}>{p.name} · {p.code}{p.deletedAt ? " (deleted, restores their data)" : ""}</option>)}</select>,
            <span key="a" className="flex gap-1"><button className="btn btn-primary" disabled={busy} onClick={() => approve(r)}>Approve</button><button className="btn btn-danger" onClick={() => { setReason(""); setRej(r); }}>Reject</button></span>])} />
      </Card>
      {done.length > 0 && (
        <details className="mt-4 card group">
          <summary className="cursor-pointer list-none flex items-center justify-between px-5 py-4 font-display font-semibold">Rejected requests ({done.length})<span className="text-mute text-sm font-sans font-normal group-open:hidden">Show</span><span className="text-mute text-sm font-sans font-normal hidden group-open:inline">Hide</span></summary>
          <Table head={["Name", "Instagram", "Phone", "Email", "Reason"]} empty="No rejected requests."
            rows={done.map((r) => [r.name, "@" + r.instagram_username, r.phone || "—", r.email, r.reject_reason || "—"])} />
        </details>)}
      <p className="text-xs text-mute mt-3">Approving creates the player with your default rakeback % (Settings). An admin can change it afterwards from the player&apos;s profile.</p>
      {rej && (
        <Confirm title={`Reject ${rej.name}?`} confirm="Reject request" danger onClose={() => setRej(null)}
          body={<><p>They will see this reason when they sign in.</p><textarea className="input mt-3" rows={3} placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason" /></>}
          onConfirm={() => { if (!reason.trim()) return "A reason is required."; reject(rej); }} />
      )}
    </div>
  );
}
