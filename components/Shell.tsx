"use client";
import Link from "next/link";
import { SHOW_VERIFICATION } from "@/lib/features";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LayoutDashboard, Users, CreditCard, ShieldCheck, BarChart3, Percent, HandCoins, CalendarCheck, BookOpen, LifeBuoy, MessageSquare, Banknote, Settings, Moon, Sun, Menu, Search, ClipboardCheck } from "lucide-react";
import { motion } from "motion/react";
import { Toaster, toast as sonner } from "sonner";
import CommandPalette from "./CommandPalette";
import NotifyGate from "./NotifyGate";
import { preRead } from "@/lib/autoRead";
import { useStore } from "@/lib/store";
import { label, abc } from "@/lib/format";
import DayClock from "./DayClock";
import { checkPayment } from "@/lib/logic";
import { supabase } from "@/lib/supabase";
import Login from "./Login";
import PlayerHome from "./PlayerHome";

const ALL_NAV = [
  { href: "/", name: "Dashboard", icon: LayoutDashboard },
  { href: "/players", name: "Players", icon: Users, group: "Desk", badge: "requests" },
  { href: "/chat", name: "Chat", icon: MessageSquare, badge: "chat" },
  { href: "/cashout", name: "Cashout", icon: Banknote },
  { href: "/credits", name: "Credits", icon: HandCoins },
  { href: "/rake", name: "Rake", icon: BarChart3 },
  { href: "/rakeback", name: "Rakeback & Freebies", icon: Percent },
  { href: "/settlement", name: "Settlement", icon: CalendarCheck },
  { href: "/payments", name: "Payments", icon: CreditCard, group: "Records" },
  { href: "/verification", name: "Verification", icon: ShieldCheck, badge: "queue" },
  { href: "/ledger", name: "All Transactions", icon: BookOpen },
  { href: "/day-closing", name: "Day closing", icon: ClipboardCheck },
  { href: "/support", name: "Support", icon: LifeBuoy },
  { href: "/settings", name: "Settings", icon: Settings, group: "Admin" },
];
// Hidden pages (lib/features.ts) are left out of the menu, the search box and the phone tab bar.
const NAV = ALL_NAV.filter((n) => SHOW_VERIFICATION || n.href !== "/verification");

/** Phone tab bar: the four most-used pages plus "More" (opens the full menu). */
const TABS: { label: string; href?: string; icon: typeof Users; badge?: string }[] = [
  { label: "Home", href: "/", icon: LayoutDashboard },
  { label: "Players", href: "/players", icon: Users, badge: "requests" },
  { label: "Chat", href: "/chat", icon: MessageSquare, badge: "chat" },
  SHOW_VERIFICATION ? { label: "Verify", href: "/verification", icon: ShieldCheck, badge: "queue" } : { label: "Payments", href: "/payments", icon: CreditCard },
  { label: "More", icon: Menu },
];

export default function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { db, ready, me, setAdmin, toast, live, auth, signOut, refresh, refreshPayments, allowed, myPlayerId, pendingSignups } = useStore();
  const [chatWaiting, setChatWaiting] = useState(0);
  const [dark, setDark] = useState(false);
  const [open, setOpen] = useState(false);
  const themeReady = useRef(false);
  useEffect(() => { setDark(document.documentElement.classList.contains("dark")); }, []);
  useEffect(() => { if (!themeReady.current) { themeReady.current = true; return; } document.documentElement.classList.toggle("dark", dark); try { localStorage.setItem("ops-theme", dark ? "dark" : "light"); } catch {} }, [dark]);
  useEffect(() => setOpen(false), [path]);
  // Pick up payments queued from chat screenshots. ponytail: polling; Supabase Realtime if 30s feels slow.
  useEffect(() => { if (!live || auth !== "ready") return; const t = setInterval(() => { if (!document.hidden) refresh(); }, 30000); return () => clearInterval(t); }, [live, auth, refresh]);

  // Live panel: Supabase pushes every change to every table (supabase/realtime-all.sql). Any change reloads the panel's
  // data and tells self-loading screens ("data-changed"), batched over 500 ms. Chat has its own instant listeners.
  // Row-level security still decides who receives which change. The timers stay as a safety net.
  // ponytail: full reload per change burst; fine at this club's size, switch to per-table patches if it ever feels slow.
  useEffect(() => {
    if (!live || auth !== "ready" || !supabase) return;
    const staff = allowed("support");
    let t: ReturnType<typeof setTimeout> | undefined; let tp: ReturnType<typeof setTimeout> | undefined;
    const waiting = async () => { const { data } = await supabase!.rpc("chat_waiting_count"); if (typeof data === "number") setChatWaiting(data); };
    if (staff) waiting();
    const ch = supabase.channel("panel-live")
      .on("postgres_changes", { event: "*", schema: "public" }, (e) => {
        if (e.table === "player_messages") { if (staff) waiting(); return; }
        // A new or changed payment shows within ~0.2 s via the payments-only fetch; the full reload follows in the background.
        if (e.table === "payments" || e.table === "payment_verification_logs") { clearTimeout(tp); tp = setTimeout(refreshPayments, 120); }
        clearTimeout(t); t = setTimeout(() => { refresh(); window.dispatchEvent(new Event("data-changed")); }, e.table === "payments" ? 1500 : 500);
      })
      .subscribe();
    const iv = staff ? setInterval(waiting, 30000) : undefined;
    return () => { clearTimeout(t); clearTimeout(tp); if (iv) clearInterval(iv); supabase!.removeChannel(ch); };
  }, [live, auth, allowed, refresh, refreshPayments]);
  const queue = db.payments.filter((p) => ["pending", "under_review", "mismatch", "duplicate"].includes(p.status)).length;
  const current = NAV.find((n) => (n.href === "/" ? path === "/" : path === n.href || path.startsWith(n.href + "/")));
  void checkPayment;
  useEffect(() => { if (toast) sonner(toast); }, [toast]);
  // New screenshot payments are read in the background right away, so the details are ready when someone opens them.
  useEffect(() => {
    if (!live || auth !== "ready" || !allowed("verify_payment")) return;
    const todo = db.payments.filter((p) => p.proofUrl && p.status === "pending" && !(p.amount > 0) && !p.utr.trim())
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    if (todo.length && SHOW_VERIFICATION) preRead(todo, db.accounts.filter((a) => a.status === "active"));
  }, [db.payments, db.accounts, live, auth, allowed]);

  // Until we know who is signed in, show nothing of the panel (no sidebar, no pages).
  if (live && !ready) return <div className="min-h-screen grid place-items-center" aria-busy="true"><img src="/logo.svg" alt="7deuce" className="h-10 w-auto opacity-80 animate-pulse" /></div>;
  if (live && ready && auth !== "ready") return <Login />;
  // The login door they chose must match who they are: team accounts can't enter via "Players" and players can't enter via "7deuce team".
  let door: string | null = null; try { door = localStorage.getItem("ops-who"); } catch {}
  if (live && ready && ((door === "player" && !myPlayerId) || (door === "team" && myPlayerId))) return <Login block={door === "player" ? "team-account" : "player-account"} />;
  if (ready && me.role === "player") return <><PlayerHome /><NotifyGate who="player" /></>;
  return (
    <div className="min-h-screen lg:flex">
      {open && <div className="fade fixed inset-0 z-30 bg-[rgb(6_17_13/.35)] backdrop-blur-[4px] lg:hidden" onClick={() => setOpen(false)} aria-hidden />}
      <aside className={`side-sheet fixed lg:sticky top-0 z-40 h-[100dvh] lg:h-screen w-[284px] shrink-0 p-2 lg:p-3 transition-transform duration-200 ease-[cubic-bezier(.23,1,.32,1)] ${open ? "" : "-translate-x-[105%] lg:translate-x-0"}`}>
       <div className="glass-strong h-full rounded-[28px] flex flex-col overflow-hidden">
        <div className="flex items-center gap-2.5 px-5 h-16">
          <img src="/logo.svg" alt="7deuce" width={120} height={30} className="h-[30px] w-auto" />
          <button className="btn !px-2 ml-auto" aria-label={dark ? "Switch to light theme" : "Switch to dark theme"} onClick={() => setDark(!dark)}>{dark ? <Sun size={15} /> : <Moon size={15} />}</button>
        </div>
        <div className="px-3 pb-2 space-y-2"><DayClock />
          <button className="glass-chip w-full flex items-center gap-2.5 h-10 px-3.5 rounded-full text-mute text-[13px] hover:text-ink transition-colors" onClick={() => window.dispatchEvent(new Event("open-palette"))}><Search size={15} aria-hidden /><span className="flex-1 text-left">Find page or player</span><kbd className="text-[10.5px] font-semibold rounded-md border border-line px-1.5 py-0.5">Ctrl K</kbd></button></div>
        <nav className="flex-1 overflow-y-auto px-3 pb-3 isolate" aria-label="Main">
          {NAV.map((n) => {
            const active = n === current; const Icon = n.icon;
            const count = n.badge === "queue" ? queue : n.badge === "chat" ? chatWaiting : n.badge === "requests" ? pendingSignups : 0;
            return (
              <div key={n.href}>
                {n.group && <div className="eyebrow !text-[10px] px-3 pt-5 pb-1.5">{n.group}</div>}
                <Link href={n.href} aria-current={active ? "page" : undefined}
                  className={`group relative flex items-center gap-3 h-10 px-3.5 rounded-full text-[13.5px] font-medium transition-colors ${active ? "text-ink font-semibold" : "text-mute hover:bg-[rgb(var(--rim)/calc(var(--hi-a)*.3))] hover:text-ink"}`}>
                  {active && <motion.span layoutId="nav-pill" className="glass-chip absolute inset-0 -z-10 rounded-full" transition={{ type: "spring", stiffness: 480, damping: 36 }} />}
                  <Icon size={16} className={active ? "text-brand" : "opacity-80 group-hover:opacity-100"} aria-hidden /><span className="flex-1 truncate">{n.name}</span>
                  {count > 0 && <span className="min-w-5 h-5 grid place-items-center text-[11px] font-semibold tabular-nums rounded-full bg-orange-500/20 text-orange-700 dark:text-orange-300 px-1.5" aria-label={n.badge === "requests" ? `${count} new player requests` : `${count} waiting`}>{count}</span>}
                </Link>
              </div>
            );
          })}
        </nav>
        <div className="p-3 border-t border-line/60">
          {live ? (
            <div className="flex items-center gap-2.5">
              <span className="h-9 w-9 shrink-0 grid place-items-center rounded-full bg-brand/15 text-brand font-display font-semibold" aria-hidden>{(me.name || "?").trim().charAt(0).toUpperCase()}</span>
              <div className="min-w-0 flex-1"><div className="font-semibold truncate leading-tight">{me.name}</div><div className="text-xs text-mute">{label(me.role)}</div></div>
              <button className="btn" onClick={signOut}>Sign out</button>
            </div>
          ) : (<>
            <label className="label">Acting as (demo roles)</label>
            <select className="input" value={me.id} onChange={(e) => setAdmin(e.target.value)}>
              <optgroup label="Team">{abc(db.admins.filter((a) => a.status === "active")).map((a) => <option key={a.id} value={a.id}>{a.name} · {label(a.role)}</option>)}</optgroup>
              <optgroup label="Players (see their screen)">{abc(db.players.filter((p) => !p.deletedAt)).map((p) => <option key={p.id} value={"player:" + p.id}>{p.name} · Player</option>)}</optgroup>
            </select></>)}
        </div>
       </div>
      </aside>
      <div className="flex-1 min-w-0">
        {/* Phones: a slim top bar (clear of the notch) and an app-style tab bar at the bottom. Desktop keeps the sidebar. */}
        <header className="glass-strong lg:hidden sticky z-20 mx-2 h-14 rounded-full flex items-center gap-3 pl-5 pr-3" style={{ top: "calc(var(--sat) + 8px)", marginTop: "calc(var(--sat) + 8px)" }}>
          <span className="font-display font-semibold text-[17px] truncate">{current?.name ?? ""}</span>
          <button className="ml-auto h-10 w-10 grid place-items-center rounded-full text-mute hover:text-ink" aria-label="Search pages and players" onClick={() => window.dispatchEvent(new Event("open-palette"))}><Search size={18} /></button>
          <img src="/logo.svg" alt="7deuce" width={88} height={22} className="h-[22px] w-auto" />
        </header>
        <main className="px-4 pt-5 pb-32 lg:pl-5 lg:pr-8 lg:py-8 max-w-[1320px]" key={path}>
          {ready ? children : <div className="space-y-4" aria-busy="true" aria-label="Loading"><div className="skeleton h-8 w-56" /><div className="grid gap-4 grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-24" />)}</div><div className="skeleton h-72" /></div>}
        </main>
      </div>
      <Toaster position="bottom-center" mobileOffset={{ bottom: "calc(var(--sab) + 84px)" }} theme={dark ? "dark" : "light"} toastOptions={{ className: "glass-strong !rounded-full !border-[rgb(var(--rim)/var(--rim-a))] !bg-[rgb(var(--glass)/var(--glass-strong-a))] !text-ink !font-sans !text-[13.5px] !px-5" }} />
      <nav aria-label="Quick navigation" className="lg:hidden fixed inset-x-2 z-30 glass-strong rounded-[26px] grid grid-cols-5" style={{ bottom: "calc(var(--sab) + 8px)" }}>
        {TABS.map((t) => {
          const n = t.href ? NAV.find((x) => x.href === t.href)! : null;
          const active = n ? n === current : open || !TABS.some((x) => x.href && NAV.find((y) => y.href === x.href) === current);
          const count = t.badge === "queue" ? queue : t.badge === "chat" ? chatWaiting : t.badge === "requests" ? pendingSignups : 0;
          const Icon = t.icon;
          const inner = (<>
            <span className="relative"><Icon size={21} strokeWidth={active ? 2.3 : 1.8} aria-hidden />
              {count > 0 && <span className="absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] px-1 grid place-items-center rounded-full bg-orange-500 text-white text-[10.5px] font-bold tabular-nums">{count > 99 ? "99+" : count}</span>}</span>
            <span className="text-[10.5px] font-semibold leading-none">{t.label}</span></>);
          const cls = `h-[62px] flex flex-col items-center justify-center gap-1.5 transition-colors ${active ? "text-brand" : "text-mute"}`;
          return n ? <Link key={t.label} href={n.href} className={cls} aria-current={active ? "page" : undefined} aria-label={count ? `${t.label}, ${count} new` : t.label}>{inner}</Link>
            : <button key={t.label} className={cls} onClick={() => setOpen(true)} aria-label="More pages" aria-expanded={open}>{inner}</button>;
        })}
      </nav>
      <CommandPalette pages={NAV} />
      {ready && <NotifyGate who="team" />}
    </div>
  );
}
