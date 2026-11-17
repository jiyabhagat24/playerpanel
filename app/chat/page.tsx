"use client";
import { useEffect, useState } from "react";
import { ArrowLeft, Search } from "lucide-react";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";
import { Chat, type Msg } from "@/components/Chat";
import ChatName from "@/components/ChatName";
import Broadcast from "@/components/Broadcast";
import { useStore } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import { ago } from "@/lib/format";

export default function ChatPage() {
  const { db, live, allowed, me } = useStore();
  const meRow = db.admins.find((a) => a.id === me.id);
  const [sel, setSel] = useState<string | null>(null); const [q, setQ] = useState("");
  const [last, setLast] = useState<Record<string, Msg>>({});

  // Latest message per player, to sort the list and flag who is waiting for a reply.
  useEffect(() => {
    if (!supabase) return;
    const load = async () => {
      const { data } = await supabase!.from("player_messages").select("*").order("created_at", { ascending: false }).limit(500);
      const m: Record<string, Msg> = {};
      (data as Msg[] | null)?.forEach((x) => { if (!x.unsent_at && !m[x.player_id]) m[x.player_id] = x; });
      setLast(m);
    };
    load(); const t = setInterval(load, 30000);
    const ch = supabase.channel("chat-list").on("postgres_changes", { event: "*", schema: "public", table: "player_messages" }, load).subscribe();
    return () => { clearInterval(t); supabase!.removeChannel(ch); };
  }, []);

  if (!live) return <><PageHeader title="Chat" /><Card><Empty text="Chat is available once the app is connected to Supabase." /></Card></>;
  if (!allowed("support")) return <><PageHeader title="Chat" /><Card><Empty text="Your role cannot use chat." /></Card></>;

  const players = db.players
    .filter((p) => [p.name, p.instagram, p.code].join(" ").toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (last[b.id]?.created_at ?? "").localeCompare(last[a.id]?.created_at ?? ""));
  const cur = db.players.find((p) => p.id === sel);

  return (
    <>
      <PageHeader title="Chat" desc="Talk to each player, swap screenshots, send a payment UPI and receive their payout UPI." actions={<Broadcast />} />
      {meRow && !meRow.chatName && (
        <div className="card p-4 mb-4 flex flex-wrap items-center gap-3">
          <div className="flex-1 min-w-[220px]"><div className="font-semibold">Choose the name players will see</div><p className="text-mute text-xs">Players never see your real name. You set this once; after that only an admin can change it in Settings. Until then you show as 7deuce team.</p></div>
          <ChatName a={meRow} editable />
        </div>)}
      <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)] [&>*]:min-w-0">
        <div className={cur ? "hidden lg:block" : ""}><Card pad={false}>
          <div className="p-3 relative"><Search size={14} className="absolute left-5 top-5.5 text-mute" style={{ top: 22 }} /><input className="input !pl-8" placeholder="Search players" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search players" /></div>
          <div className="max-h-[60dvh] lg:max-h-[560px] overflow-y-auto overflow-x-hidden">
            {players.length === 0 && <Empty text="No players." />}
            {players.map((p) => {
              const l = last[p.id]; const waiting = l?.sender_role === "player";
              return (
                <button key={p.id} onClick={() => setSel(p.id)} className={`w-full min-w-0 text-left px-4 py-3 border-t border-line hover:bg-[rgb(var(--rim)/calc(var(--hi-a)*.3))] ${sel === p.id ? "bg-brand/15" : ""}`}>
                  <div className="flex items-center justify-between gap-2"><span className="font-medium truncate">{p.name}</span>{waiting && <Badge tone="amber">Reply</Badge>}</div>
                  <div className="text-xs text-mute truncate">{l ? (l.kind === "image" ? "📷 Screenshot" : l.kind === "upi" ? "UPI " + l.body : l.body) : "No messages"}{l ? " · " + ago(l.created_at) : ""}</div>
                  {!p.hasLogin && <div className="text-[11px] text-mute">No login yet, they can&apos;t see messages</div>}
                </button>
              );
            })}
          </div>
        </Card></div>
        <div className={cur ? "" : "hidden lg:block"}>
        {cur && <button className="lg:hidden mb-3 inline-flex items-center gap-1.5 h-10 px-1 text-[15px] font-semibold text-brand" onClick={() => setSel(null)}><ArrowLeft size={18} aria-hidden />All chats</button>}
        <Card title={cur ? cur.name : "Select a player"} sub={cur ? `${cur.code} · @${cur.instagram}${cur.payoutUpi ? " · payout UPI " + cur.payoutUpi : ""}` : undefined}>
          {cur ? <Chat key={cur.id} playerId={cur.id} as="staff" /> : <Empty text="Pick a player on the left to open the conversation." />}
        </Card></div>
      </div>
    </>
  );
}
