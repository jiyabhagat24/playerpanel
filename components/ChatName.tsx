"use client";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import type { Admin } from "@/lib/types";

/** Settings → Team: the dummy name players see for this team member, everywhere in chat (old messages too). */
export default function ChatName({ a, editable }: { a: Admin; editable: boolean }) {
  const { refresh, notify, live } = useStore();
  const [v, setV] = useState(a.chatName ?? "");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  if (!editable) return <span className={a.chatName ? "" : "text-mute"}>{a.chatName || "7deuce team"}</span>;
  const save = async () => {
    const n = v.trim();
    if (n === (a.chatName ?? "")) return;
    if (n.length < 2) { setErr("2 to 40 characters"); return; }
    if (!live || !supabase) { setErr("Needs the live database"); return; }
    setBusy(true); setErr("");
    const { error } = await supabase.rpc("set_member_chat_name", { p_admin: a.id, p_name: n });
    setBusy(false);
    if (error) { setErr(error.message.includes("set_member_chat_name") ? "Run supabase/chat-names-settings.sql first" : error.message); return; }
    notify(`Players now see ${a.name} as ${n}`); refresh();
  };
  return (
    <div className="min-w-[180px]">
      <input className="input !h-8" value={v} maxLength={40} placeholder="7deuce team" aria-label={`Chat name for ${a.name}`} disabled={busy}
        onChange={(e) => setV(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setV(a.chatName ?? ""); }} />
      {err && <p role="alert" className="text-red-600 dark:text-red-400 text-[11px] mt-1">{err}</p>}
    </div>
  );
}
