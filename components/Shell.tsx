"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LayoutDashboard, Users, CreditCard, ShieldCheck, BarChart3, Percent, HandCoins, CalendarCheck, BookOpen, LifeBuoy, MessageSquare, Banknote, Settings, Moon, Sun, Menu, Hexagon } from "lucide-react";
import { useStore } from "@/lib/store";
import { label } from "@/lib/format";
import { checkPayment } from "@/lib/logic";
import { supabase } from "@/lib/supabase";
import Login from "./Login";
import PlayerHome from "./PlayerHome";

const NAV = [
  { href: "/", name: "Dashboard", icon: LayoutDashboard },
  { href: "/players", name: "Players", icon: Users },
  { href: "/chat", name: "Chat", icon: MessageSquare, badge: "chat" },
  { href: "/payments", name: "Payments", icon: CreditCard },
  { href: "/verification", name: "Verification", icon: ShieldCheck, badge: "queue" },
  { href: "/cashout", name: "Cashout", icon: Banknote },
  { href: "/rake", name: "Rake", icon: BarChart3 },
  { href: "/rakeback", name: "Rakeback & Freebies", icon: Percent },
  { href: "/credits", name: "Credits", icon: HandCoins },
  { href: "/settlement", name: "Settlement", icon: CalendarCheck },
  { href: "/ledger", name: "All Transactions", icon: BookOpen },
  { href: "/support", name: "Support", icon: LifeBuoy },
  { href: "/settings", name: "Settings", icon: Settings },
];

export default function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { db, ready, me, setAdmin, toast, live, auth, signOut, refresh, allowed, myPlayerId } = useStore();
  const [chatWaiting, setChatWaiting] = useState(0);
  const [dark, setDark] = useState(false);
  const [open, setOpen] = useState(false);
  const themeReady = useRef(false);
  useEffect(() => { setDark(document.documentElement.classList.contains("dark")); }, []);
  useEffect(() => { if (!themeReady.current) { themeReady.current = true; return; } document.documentElement.classList.toggle("dark", dark); try { localStorage.setItem("ops-theme", dark ? "dark" : "light"); } catch {} }, [dark]);
  useEffect(() => setOpen(false), [path]);
  // Pick up payments queued from chat screenshots. ponytail: polling; Supabase Realtime if 30s feels slow.
  useEffect(() => { if (!live || auth !== "ready") return; const t = setInterval(() => { if (!document.hidden) refresh(); }, 30000); return () => clearInterval(t); }, [live, auth, refresh]);

  // Live counts: Supabase pushes message and payment changes; the timer is only a safety net.
  useEffect(() => {
    if (!live || auth !== "ready" || !supabase || !allowed("support")) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const waiting = async () => { const { data } = await supabase!.rpc("chat_waiting_count"); if (typeof data === "number") setChatWaiting(data); };
    waiting();
    const ch = supabase.channel("nav-badges")
      .on("postgres_changes", { event: "*", schema: "public", table: "player_messages" }, waiting)
      .on("postgres_changes", { event: "*", schema: "public", table: "payments" }, () => { clearTimeout(t); t = setTimeout(refresh, 600); })
      .subscribe();
    const iv = setInterval(waiting, 30000);
    return () => { clearTimeout(t); clearInterval(iv); supabase!.removeChannel(ch); };
  }, [live, auth, allowed, refresh]);
  const queue = db.payments.filter((p) => ["pending", "under_review", "mismatch", "duplicate"].includes(p.status)).length;
  const current = NAV.find((n) => (n.href === "/" ? path === "/" : path === n.href || path.startsWith(n.href + "/")));
  void checkPayment;

  // Until we know who is signed in, show nothing of the panel (no sidebar, no pages).
  if (live && !ready) return <div className="min-h-screen grid place-items-center bg-bg text-mute text-sm">Loading…</div>;
  if (live && ready && auth !== "ready") return <Login />;
  // The login door they chose must match who they are: team accounts can't enter via "Players" and players can't enter via "7deuce team".
  let door: string | null = null; try { door = localStorage.getItem("ops-who"); } catch {}
  if (live && ready && ((door === "player" && !myPlayerId) || (door === "team" && myPlayerId))) return <Login block={door === "player" ? "team-account" : "player-account"} />;
  if (live && ready && me.role === "player") return <PlayerHome />;
  return (
    <div className="min-h-screen lg:flex">
      <aside className={`fixed lg:sticky top-0 z-40 h-screen w-64 shrink-0 bg-panel border-r border-line flex flex-col transition-transform ${open ? "" : "-translate-x-full lg:translate-x-0"}`}>
        <div className="flex items-center gap-2.5 px-4 h-14 border-b border-line">
          <span className="grid place-items-center h-9 w-9 rounded-xl bg-gradient-to-br from-brand to-brand/70 text-[rgb(var(--brand-ink))] shadow-[0_8px_18px_-8px_rgb(var(--brand)/.9)]"><Hexagon size={17} /></span>
          <div className="leading-tight"><div className="font-semibold">7deuceOps</div><div className="text-[10px] tracking-widest text-mute">OPERATIONS PANEL</div></div>
          <button className="btn !px-2 ml-auto" aria-label="Toggle theme" onClick={() => setDark(!dark)}>{dark ? <Sun size={15} /> : <Moon size={15} />}</button>
        </div>
        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {NAV.map((n) => {
            const active = n === current; const Icon = n.icon;
            return (
              <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined}
                className={`relative flex items-center gap-3 h-10 px-3 rounded-xl text-[13.5px] font-medium transition-colors ${active ? "bg-brand/[.12] text-brand font-semibold before:absolute before:left-0 before:top-2.5 before:bottom-2.5 before:w-[3px] before:rounded-full before:bg-brand" : "text-mute hover:bg-panel2 hover:text-ink"}`}>
                <Icon size={16} /><span className="flex-1 truncate">{n.name}</span>
                {(n.badge === "queue" ? queue : n.badge === "chat" ? chatWaiting : 0) > 0 && <span className="text-[11px] rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 px-1.5">{n.badge === "queue" ? queue : chatWaiting}</span>}
              </Link>
            );
          })}
        </nav>
        <div className="p-3 border-t border-line">
          {live ? (
            <div className="flex items-center justify-between gap-2"><div className="min-w-0"><div className="font-medium truncate">{me.name}</div><div className="text-xs text-mute">{label(me.role)}</div></div><button className="btn" onClick={signOut}>Sign out</button></div>
          ) : (<>
            <label className="label">Acting as (demo roles)</label>
            <select className="input" value={me.id} onChange={(e) => setAdmin(e.target.value)}>
              {db.admins.filter((a) => a.status === "active").map((a) => <option key={a.id} value={a.id}>{a.name} · {label(a.role)}</option>)}
            </select></>)}
        </div>
      </aside>
      <div className="flex-1 min-w-0">
        {/* Desktop has no top bar. On phones a slim bar keeps the button that opens the sidebar. */}
        <header className="lg:hidden sticky top-0 z-30 h-12 bg-bg/90 backdrop-blur border-b border-line flex items-center px-4">
          <button className="btn !px-2" aria-label="Menu" onClick={() => setOpen(!open)}><Menu size={15} /></button>
        </header>
        <main className="p-4 lg:p-6 max-w-[1400px]">
          {ready ? children : <div className="text-mute py-20 text-center">Loading workspace…</div>}
        </main>
      </div>
      {toast && <div role="status" className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[60] rounded-lg bg-ink text-bg px-4 py-2 shadow-lg">{toast}</div>}
    </div>
  );
}
