"use client";
import { useMemo, useState } from "react";
import { Megaphone, Search } from "lucide-react";
import { useStore } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import { abc } from "@/lib/format";
import { ErrorText, Overlay } from "./ui";

/** Send one message into many players' chats at once. Each copy is a normal staff message in that player's chat. */
export default function Broadcast() {
  const { db, notify, live } = useStore();
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState<"all" | "selected">("all");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [q, setQ] = useState(""); const [text, setText] = useState("");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const players = useMemo(() => abc(db.players.filter((p) => !p.deletedAt && p.status === "active")), [db.players]);
  const shown = players.filter((p) => [p.name, p.code, p.instagram, p.clubggId].join(" ").toLowerCase().includes(q.toLowerCase()));
  const ids = to === "all" ? players.map((p) => p.id) : [...picked];
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const send = async () => {
    const body = text.trim();
    if (!body) { setErr("Write a message first."); return; }
    if (!ids.length) { setErr("Choose at least one player."); return; }
    if (!live || !supabase) { setErr("Demo copy: broadcasting works on the live site."); return; }
    setBusy(true); setErr("");
    // One insert for everyone. The database stamps each copy with the sender's chat name, never their real name.
    const { error } = await supabase.from("player_messages").insert(ids.map((id) => ({ player_id: id, sender_role: "staff", sender_name: "7deuce team", kind: "text", body })));
    setBusy(false);
    if (error) { setErr(error.message); return; }
    notify(`Broadcast sent to ${ids.length} player${ids.length === 1 ? "" : "s"}`);
    setOpen(false); setText(""); setPicked(new Set()); setTo("all");
  };

  return (<>
    <button className="btn btn-primary" onClick={() => { setErr(""); setOpen(true); }}><Megaphone size={14} aria-hidden />Broadcast</button>
    {open && (
      <Overlay title="Broadcast message" onClose={() => setOpen(false)} wide>
        <div className="grid gap-4">
          <div role="radiogroup" aria-label="Send to" className="glass-chip grid grid-cols-2 gap-1 p-1 rounded-full">
            {([["all", `All players (${players.length})`], ["selected", `Selected (${picked.size})`]] as const).map(([v, l]) => (
              <button key={v} type="button" role="radio" aria-checked={to === v} onClick={() => setTo(v)}
                className={`h-10 rounded-full text-[13.5px] font-semibold transition-colors ${to === v ? "bg-brand text-[rgb(var(--brand-ink))]" : "text-mute hover:text-ink"}`}>{l}</button>))}
          </div>
          {to === "selected" && (
            <div>
              <div className="flex gap-2 mb-2">
                <div className="relative flex-1"><Search size={14} className="absolute left-3 top-2.5 text-mute" aria-hidden /><input className="input !pl-9" placeholder="Search players" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search players" /></div>
                <button type="button" className="btn" onClick={() => setPicked(new Set([...picked, ...shown.map((p) => p.id)]))}>Select shown</button>
                <button type="button" className="btn" onClick={() => setPicked(new Set())} disabled={!picked.size}>Clear</button>
              </div>
              <div className="max-h-56 overflow-y-auto rounded-2xl border border-line/60 divide-y divide-line/40">
                {shown.length ? shown.map((p) => (
                  <label key={p.id} className="flex items-center gap-3 px-3 py-2 cursor-pointer hover:bg-[rgb(var(--rim)/calc(var(--hi-a)*.3))]">
                    <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--brand))]" checked={picked.has(p.id)} onChange={() => toggle(p.id)} />
                    <span className="flex-1 truncate">{p.name}</span><span className="text-xs text-mute tabular-nums">{p.code}</span>
                  </label>)) : <p className="text-mute text-center py-6">No players match.</p>}
              </div>
            </div>
          )}
          <label><span className="label">Message</span>
            <textarea className="input" rows={4} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. Tonight's tournament starts at 9 PM. Register on ClubGG." /></label>
          <p className="text-xs text-mute">Each player gets this in their own chat from your chat name. Replies come back to their chat, not to everyone.</p>
          <ErrorText text={err} />
          <div className="flex justify-end gap-2">
            <button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={busy || !text.trim() || !ids.length} onClick={send}>{busy ? "Sending…" : `Send to ${ids.length} player${ids.length === 1 ? "" : "s"}`}</button>
          </div>
        </div>
      </Overlay>
    )}
  </>);
}
