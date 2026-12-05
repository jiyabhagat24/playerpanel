"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Copy, Forward, ImagePlus, Landmark, Pin, PinOff, Send, Undo2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import { dt, abc } from "@/lib/format";
import { useProofUrl } from "./useProof";
import { Confirm, Overlay } from "./ui";
import { toUploadJpeg } from "@/lib/ocr";

export interface Msg { id: string; player_id: string; sender_role: "staff" | "player"; sender_name: string; kind: "text" | "image" | "upi"; body: string | null; image_path: string | null; created_at: string; sender_id: string | null; edited_at: string | null; original_body: string | null; pinned_at?: string | null; unsent_at?: string | null }
const BUCKET = "chat-images";

function Img({ path }: { path: string }) {
  const url = useProofUrl(path, BUCKET);
  return url ? <a href={url} target="_blank" rel="noreferrer"><img src={url} alt="Shared screenshot" className="max-h-56 rounded-lg border border-line" /></a> : <span className="text-mute">Loading image…</span>;
}

/** One conversation. `as` decides which side is "me". Polls every 5s (ponytail: swap for Supabase Realtime if that feels slow). */
export function Chat({ playerId, as }: { playerId: string; as: "staff" | "player" }) {
  const { db, me, notify } = useStore();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState(""); const [upi, setUpi] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const [acct, setAcct] = useState("");
  const [editing, setEditing] = useState<{ id: string; v: string } | null>(null);
  // The picture shows in the chat straight away ("Sending…") while it is shrunk and uploaded.
  const [sending, setSending] = useState<string | null>(null);
  const [uid, setUid] = useState("");
  useEffect(() => { supabase?.auth.getUser().then(({ data }) => setUid(data.user?.id ?? "")); }, []);
  const end = useRef<HTMLDivElement>(null);
  const accounts = db.accounts.filter((a) => a.status === "active");
  const player = db.players.find((p) => p.id === playerId);

  const load = useCallback(async () => {
    if (!supabase) return;
    // The newest 500, shown oldest first. (Ascending + limit would cut off the newest messages in long chats.)
    const { data, error } = await supabase.from("player_messages").select("*").eq("player_id", playerId).order("created_at", { ascending: false }).limit(500);
    if (error) setErr(error.message); else setMsgs(((data ?? []) as Msg[]).filter((m) => !m.unsent_at).reverse()); // unsent = gone for everyone
  }, [playerId]);
  // Live via Supabase Realtime; the slow timer is only a safety net.
  useEffect(() => {
    load(); const t = setInterval(load, 30000);
    const ch = supabase?.channel("chat-" + playerId).on("postgres_changes", { event: "*", schema: "public", table: "player_messages", filter: "player_id=eq." + playerId }, load).subscribe();
    return () => { clearInterval(t); if (ch) supabase!.removeChannel(ch); };
  }, [load, playerId]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs.length, sending]);

  const name = as === "staff" ? me.chatName || "7deuce team" : player?.name ?? "Player";
  const send = async (row: Partial<Msg>) => {
    setBusy(true); setErr("");
    const { error } = await supabase!.from("player_messages").insert({ player_id: playerId, sender_role: as, sender_name: name, ...row });
    setBusy(false);
    if (error) { setErr(error.message); return false; }
    await load(); return true;
  };
  const sendText = async (e: React.FormEvent) => { e.preventDefault(); if (text.trim() && await send({ kind: "text", body: text.trim() })) setText(""); };
  const sendImage = async (file?: File) => {
    if (!file) return;
    if (file.type && !file.type.startsWith("image/")) { setErr("Send a picture (screenshot or photo)."); return; }
    setBusy(true); setErr("");
    const preview = URL.createObjectURL(file); setSending(preview);
    const done = () => { setSending(null); URL.revokeObjectURL(preview); };
    // Every picture is shrunk to a JPEG under 2 MB on the phone first (iPhone screenshots are often bigger; photos may be HEIC).
    let jpg: Blob;
    try { jpg = await toUploadJpeg(file); } catch (e) { setBusy(false); done(); setErr((e as Error).message); return; }
    // Usually a JPEG; the original PNG/WebP when the phone can't convert it (see toUploadJpeg).
    const ext = jpg.type === "image/png" ? "png" : jpg.type === "image/webp" ? "webp" : "jpg";
    const path = `${playerId}/${crypto.randomUUID()}.${ext}`;
    const up = await supabase!.storage.from(BUCKET).upload(path, jpg, { contentType: jpg.type || "image/jpeg" });
    setBusy(false);
    if (up.error) { done(); setErr("Upload failed: " + up.error.message); return; }
    await send({ kind: "image", image_path: path });
    done();
  };
  const staffUpi = async () => { const a = accounts.find((x) => x.id === acct); if (a && await send({ kind: "upi", body: a.identifier })) setAcct(""); };
  const playerUpi = async () => {
    setBusy(true); setErr("");
    const { error } = await supabase!.rpc("share_my_upi", { p_upi: upi });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    setUpi(""); notify("UPI shared"); await load();
  };
  const saveEdit = async () => {
    if (!editing) return;
    const { error } = await supabase!.rpc("edit_message", { p_id: editing.id, p_body: editing.v });
    if (error) { setErr(error.message); return; }
    setErr(""); setEditing(null); await load();
  };
  // Forward any message into another player's chat. A player's UPI goes as plain text so it never reads like our own payment instruction; a screenshot is copied into the target player's folder.
  const [fwd, setFwd] = useState<Msg | null>(null); const [fwdTo, setFwdTo] = useState("");
  const canForward = (m: Msg) => as === "staff" && !m.unsent_at;
  const forward = async () => {
    if (!fwd || !fwdTo) return;
    setBusy(true);
    let row: Partial<Msg> = { kind: "text", body: "Forwarded: " + fwd.body };
    if (fwd.kind === "upi") row = fwd.sender_role === "staff" ? { kind: "upi", body: fwd.body } : { kind: "text", body: `Forwarded (UPI shared by ${fwd.sender_name}): ${fwd.body}` };
    if (fwd.kind === "image" && fwd.image_path) {
      const path = `${fwdTo}/fwd-${crypto.randomUUID()}.${fwd.image_path.split(".").pop() || "jpg"}`; // "fwd-" marks a forwarded copy so it never becomes a payment
      const cp = await supabase!.storage.from(BUCKET).copy(fwd.image_path, path);
      if (cp.error) { setBusy(false); setErr("Could not copy the screenshot: " + cp.error.message); return; }
      row = { kind: "image", image_path: path };
    }
    const { error } = await supabase!.from("player_messages").insert({ player_id: fwdTo, sender_role: "staff", sender_name: name, ...row });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    setErr(""); setFwd(null); setFwdTo(""); notify("Forwarded to " + (db.players.find((x) => x.id === fwdTo)?.name ?? "player"));
  };
  const pin = async (m: Msg) => {
    const { error } = await supabase!.rpc("pin_message", { p_id: m.id, p_pinned: !m.pinned_at });
    if (error) { setErr(error.message); return; }
    setErr(""); await load();
  };
  const [unsending, setUnsending] = useState<Msg | null>(null);
  const unsend = async (m: Msg) => {
    const { error } = await supabase!.rpc("unsend_message", { p_id: m.id });
    if (error) return error.message;
    setErr(""); load();
  };
  const pinned = msgs.filter((m) => m.pinned_at && !m.unsent_at).sort((a, b) => String(b.pinned_at).localeCompare(String(a.pinned_at)));
  const preview = (m: Msg) => (m.kind === "image" ? "Screenshot" : m.kind === "upi" ? "UPI " + m.body : m.body ?? "");
  const copy =(v: string) => navigator.clipboard?.writeText(v).then(() => notify("Copied"));

  return (
    <div className="flex flex-col h-full min-w-0 lg:min-h-[420px]">
      {pinned.length > 0 && (
        <div className="mb-2 glass-chip rounded-2xl p-2 space-y-1" aria-label="Pinned messages">
          {pinned.map((m) => (
            <div key={m.id} className="flex items-center gap-2 text-[12.5px]"><Pin size={12} className="text-brand shrink-0" />
              <span className="truncate flex-1" title={preview(m)}><span className="text-mute">{m.sender_name}: </span>{preview(m)}</span>
              {as === "staff" && <button type="button" className="text-mute hover:text-ink" aria-label="Unpin" onClick={() => pin(m)}><PinOff size={13} /></button>}</div>
          ))}
        </div>
      )}
      <div className="flex-1 overflow-y-auto overflow-x-hidden space-y-2 p-3 bg-[rgb(var(--panel2)/.35)] rounded-2xl max-h-[calc(100dvh-330px)] min-h-[260px] lg:max-h-[420px]">
        {msgs.length === 0 && <p className="text-center text-mute py-8">No messages yet.</p>}
        {msgs.map((m) => {
          const mine = m.sender_role === as;
          const own = !!uid && m.sender_id === uid;
          // The team speaks as one: any team member can unsend any team message; players only their own.
          const canUnsend = own || (as === "staff" && m.sender_role === "staff");
          return (
            <div key={m.id} className={`flex ${mine ? "justify-end" : ""}`}>
              <div className={`max-w-[80%] rounded-[20px] px-3.5 py-2 ${mine ? "bg-brand text-[rgb(var(--brand-ink))]" : "glass-chip"}`}>
                <div className={`text-[11px] mb-0.5 flex items-center gap-1.5 ${mine ? "text-[rgb(var(--brand-ink)/.7)]" : "text-mute"}`}>{m.sender_name} · {dt(m.created_at)}
                  {m.pinned_at && <Pin size={11} aria-label="Pinned" />}
                  {canForward(m) && <button type="button" className="ml-auto opacity-70 hover:opacity-100" aria-label="Forward message" title="Forward" onClick={() => { setFwd(m); setFwdTo(""); }}><Forward size={12} /></button>}
                  {as === "staff" && <button type="button" className={`${canForward(m) ? "" : "ml-auto "}opacity-70 hover:opacity-100`} aria-label={m.pinned_at ? "Unpin message" : "Pin message"} title={m.pinned_at ? "Unpin" : "Pin"} onClick={() => pin(m)}>{m.pinned_at ? <PinOff size={12} /> : <Pin size={12} />}</button>}
                  {canUnsend && <button type="button" className={`${as === "staff" ? "" : "ml-auto "}opacity-70 hover:opacity-100`} aria-label="Unsend message" title="Unsend" onClick={() => setUnsending(m)}><Undo2 size={12} /></button>}</div>
                {m.kind === "image" && m.image_path && <Img path={m.image_path} />}
                {m.kind === "upi" && (
                  <div><div className={`text-[11px] ${mine ? "text-[rgb(var(--brand-ink)/.7)]" : "text-mute"}`}>{m.sender_role === "staff" ? "Pay to this UPI" : "Send my payouts to this UPI"}</div>
                    <div className="flex items-center gap-2 font-mono">{m.body}<button type="button" aria-label="Copy UPI" onClick={() => copy(m.body!)}><Copy size={13} /></button></div></div>
                )}
                {m.kind === "text" && (editing?.id === m.id ? (
                  <div className="flex gap-1 items-center">
                    <input className="input !h-7 text-ink" autoFocus value={editing.v} maxLength={1000} onChange={(e) => setEditing({ id: m.id, v: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") saveEdit(); if (e.key === "Escape") setEditing(null); }} aria-label="Edit message" />
                    <button type="button" className="btn !h-7 text-ink" onClick={saveEdit}>Save</button>
                    <button type="button" className="btn !h-7 text-ink" onClick={() => setEditing(null)}>Cancel</button>
                  </div>
                ) : (
                  <p className="whitespace-pre-wrap break-words">{m.body}
                    {m.edited_at && <span className={`text-[11px] ml-1 ${mine ? "text-[rgb(var(--brand-ink)/.7)]" : "text-mute"}`} title={m.original_body ? "Original: " + m.original_body : undefined}>(edited)</span>}
                    {mine && m.sender_id === uid && <button type="button" className="text-[11px] ml-2 underline opacity-80" onClick={() => setEditing({ id: m.id, v: m.body ?? "" })}>Edit</button>}
                  </p>
                ))}
              </div>
            </div>
          );
        })}
        {sending && (
          <div className="flex justify-end">
            <div className="max-w-[80%] rounded-[20px] px-3.5 py-2 bg-brand text-[rgb(var(--brand-ink))]">
              <img src={sending} alt="Your screenshot, sending" className="max-h-56 rounded-lg opacity-70" />
              <div className="text-[11px] mt-1 text-[rgb(var(--brand-ink)/.75)] animate-pulse">Sending…</div>
            </div>
          </div>)}
        <div ref={end} />
      </div>

      <form onSubmit={sendText} className="flex gap-2 mt-3">
        <input className="input" placeholder="Type a message" value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} aria-label="Message" />
        <label className="btn cursor-pointer" title="Send a screenshot"><ImagePlus size={14} /><input type="file" accept="image/*" className="hidden" onChange={(e) => { sendImage(e.target.files?.[0]); e.target.value = ""; }} /></label>
        <button className="btn btn-primary" disabled={busy || !text.trim()} aria-label="Send"><Send size={14} /></button>
      </form>

      <div className="flex gap-2 mt-2">
        {as === "staff" ? (<>
          <select className="input" value={acct} onChange={(e) => setAcct(e.target.value)} aria-label="Payment account to send">
            <option value="">Send a payment UPI…</option>{abc(accounts).map((a) => <option key={a.id} value={a.id}>{a.name} · {a.identifier}</option>)}</select>
          <button className="btn" type="button" disabled={busy || !acct} onClick={staffUpi}><Landmark size={14} />Send</button>
        </>) : (<>
          <input className="input" placeholder="Your UPI ID for payouts (name@bank)" value={upi} onChange={(e) => setUpi(e.target.value)} aria-label="Your UPI ID" />
          <button className="btn" type="button" disabled={busy || !upi.trim()} onClick={playerUpi}><Landmark size={14} />Share</button>
        </>)}
      </div>
      {err && <p role="alert" className="text-red-600 dark:text-red-400 text-xs mt-2">{err}</p>}
      {unsending && <Confirm title="Unsend message?" danger confirm="Unsend"
        body={<>It will be removed for everyone in this chat.{unsending.kind === "image" && unsending.sender_role === "player" ? " A screenshot already sent for payment checking stays in the verification queue." : ""}</>}
        onClose={() => setUnsending(null)} onConfirm={() => { unsend(unsending).then((e) => { if (e) setErr(e); }); }} />}
      {fwd && (
        <Overlay title="Forward message" onClose={() => setFwd(null)}>
          <p className="text-mute mb-2 text-xs">{fwd.kind === "image" ? "Screenshot" : (fwd.kind === "upi" ? "UPI " : "") + fwd.body}</p>
          <select className="input" value={fwdTo} onChange={(e) => setFwdTo(e.target.value)} aria-label="Send to player"><option value="">Choose a player…</option>{abc(db.players.filter((x) => x.id !== playerId && !x.deletedAt && x.status === "active")).map((x) => <option key={x.id} value={x.id}>{x.name} · {x.code}</option>)}</select>
          <div className="flex justify-end gap-2 mt-4"><button type="button" className="btn" onClick={() => setFwd(null)}>Cancel</button><button type="button" className="btn btn-primary" disabled={!fwdTo || busy} onClick={forward}>Forward</button></div>
        </Overlay>
      )}
    </div>
  );
}
