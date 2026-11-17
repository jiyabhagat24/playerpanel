"use client";
import { useState } from "react";
import { UserRound } from "lucide-react";
import { useStore } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import { ErrorText, Field, Overlay } from "./ui";

/** A team member's chat-only name. Players never see real names; the database stamps this on every staff message. */
export default function ChatName() {
  const { me, refresh, notify } = useStore();
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const current = me.chatName || "7deuce team";
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    const { error } = await supabase!.rpc("set_chat_name", { p_name: v });
    setBusy(false);
    if (error) { setErr(error.message.includes("set_chat_name") ? "Chat names need a quick database update first (supabase/chat-names-unsend.sql)." : error.message); return; }
    setOpen(false); notify("Players now see you as " + v.trim()); refresh();
  };
  return (<>
    <button className="btn" onClick={() => { setV(me.chatName ?? ""); setErr(""); setOpen(true); }} title="The name players see in chat">
      <UserRound size={14} aria-hidden /><span className="text-mute">Players see you as</span><strong>{current}</strong>
    </button>
    {open && (
      <Overlay title="Your chat name" onClose={() => setOpen(false)}>
        <form onSubmit={save} className="grid gap-4">
          <p className="text-mute">Players only ever see this name, never your real name. Your earlier messages switch to it too.</p>
          <Field label="Chat name"><input className="input" value={v} onChange={(e) => setV(e.target.value)} maxLength={40} minLength={2} required autoFocus placeholder="e.g. Alex from 7deuce" /></Field>
          <ErrorText text={err} />
          <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button><button className="btn btn-primary" disabled={busy || v.trim().length < 2}>{busy ? "Saving…" : "Save name"}</button></div>
        </form>
      </Overlay>
    )}
  </>);
}
