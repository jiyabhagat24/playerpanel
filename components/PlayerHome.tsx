"use client";
import { Moon, Pencil, Sun } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Card, PageHeader, Stat, Status, Table, useOnDataChange } from "./ui";
import { useStore } from "@/lib/store";
import { sumMoney } from "@/lib/calc";
import { supabase } from "@/lib/supabase";
import { useOwedCtx } from "@/components/OwedProvider";
import { Chat } from "./Chat";
import { useUnreadChat } from "./useUnreadChat";
import { PlayerDetailsForm } from "./PlayerDetailsForm";
import PlayerTransfers from "./PlayerTransfers";
import { d, dt, inr, label, mask, weekLabel } from "@/lib/format";

/** Read-only view for the "player" role. Row-level security already limits the data to the player's own rows. */
export default function PlayerHome() {
  const { db, me, myPlayerId, signOut, refresh, notify, live, setAdmin } = useStore();
  const [editing, setEditing] = useState(false);
  const owed = useOwedCtx();
  const [dark, setDark] = useState(false);
  const themeReady = useRef(false);
  useEffect(() => { setDark(document.documentElement.classList.contains("dark")); }, []);
  useEffect(() => { if (!themeReady.current) { themeReady.current = true; return; } document.documentElement.classList.toggle("dark", dark); try { localStorage.setItem("ops-theme", dark ? "dark" : "light"); } catch {} }, [dark]);
  const p = db.players.find((x) => x.id === myPlayerId);
  const calcs = [...db.calcs].sort((a, b) => b.weekStart.localeCompare(a.weekStart));
  const settled = sumMoney(calcs.filter((c) => c.status === "settled").map((c) => owed.payoutOf(owed.finalFor(c), c.id)));
  const youOwe = myPlayerId ? owed.owedNow(myPlayerId) : 0;
  const weOwe = myPlayerId ? owed.refundDue(myPlayerId) : 0;
  const credits = sumMoney(db.credits.map((c) => c.amount));
  const accounts = db.accounts.filter((a) => a.status === "active");
  const [bonuses, setBonuses] = useState<{ id: string; kind: string; amount: number; note: string | null; given_at: string }[]>([]);
  const loadBonuses = useCallback(() => { supabase?.from("bonuses").select("id,kind,amount,note,given_at").order("given_at", { ascending: false }).then(({ data }) => setBonuses((data ?? []).map((b) => ({ ...b, amount: Number(b.amount) })))); }, []);
  useEffect(() => { loadBonuses(); }, [loadBonuses]);
  useOnDataChange(loadBonuses);
  const { unread, chatRef } = useUnreadChat(myPlayerId, live);
  const bonusTotal = sumMoney(bonuses.map((b) => b.amount));

  return (
    <div className="min-h-screen">
      <header className="glass-strong sticky z-20 mx-2 h-14 rounded-full flex items-center justify-between gap-2 pl-4 pr-2 lg:px-6" style={{ top: "calc(var(--sat) + 8px)", marginTop: "calc(var(--sat) + 8px)" }}>
        <div className="flex items-center gap-2.5"><img src="/logo.svg" alt="7deuce" className="h-8 w-auto" /><span className="text-mute">· My account</span></div>
        <div className="flex items-center gap-2"><span className="text-mute hidden sm:inline">{me.name}</span>
          <button className="btn !px-2" aria-label="Toggle theme" onClick={() => setDark(!dark)}>{dark ? <Sun size={15} /> : <Moon size={15} />}</button>
          {live ? <button className="btn" onClick={signOut}>Sign out</button> : <button className="btn" onClick={() => setAdmin("")}>Back to team view</button>}</div>
      </header>
      <main className="p-4 lg:p-6 max-w-5xl mx-auto" style={{ paddingBottom: "calc(var(--sab) + 24px)" }}>
        <PageHeader title={p ? p.name : "My account"} desc={p ? `${p.code} · ClubGG name: ${p.clubggId || "—"} · Joined ${d(p.createdAt)}` : ""} />
        <div className="grid gap-3 grid-cols-2 lg:grid-cols-4 mb-5">
          <Stat label="Rakeback %" value={(p?.rakebackPct ?? 0) + "%"} hint="Your share of the rake" />
          <Stat label="Credits taken" value={inr(credits)} hint="Advances you took" />
          <Stat label="Total paid out to you" value={inr(settled)} hint="Rakeback we have paid you" />
          <Stat label="You owe us" value={inr(youOwe)} tone={youOwe > 0 ? "text-red-600 dark:text-red-400" : ""} hint="Money you still owe us" />
          {weOwe > 0 && <Stat label="We owe you" value={inr(weOwe)} tone="text-orange-600 dark:text-orange-300" hint="Money we still owe you" />}
          <Stat label="Freebies & bonuses" value={inr(bonusTotal)} hint="Total bonuses you got" />
        </div>
        <div className="space-y-4">
          {p && <Card title="My details" sub="Keep these up to date so we can reach you and pay you" actions={!editing && <button className="btn" onClick={() => setEditing(true)}><Pencil size={13} aria-hidden />Edit</button>}>
            {editing ? <PlayerDetailsForm p={p} onCancel={() => setEditing(false)} onSave={async (v) => {
              if (!live) return "Demo copy: saving your details works on the live site.";
              const { error } = await supabase!.rpc("update_my_details", { p_name: v.name, p_instagram: v.instagram, p_phone: v.phone, p_clubgg: v.clubggId, p_upi: v.payoutUpi });
              if (error) return error.message;
              setEditing(false); notify("Your details are saved"); refresh(); return "";
            }} /> : (
              <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3">{([["Name", p.name], ["Instagram", "@" + p.instagram], ["Phone", p.phone], ["ClubGG Name", p.clubggId], ["Payout UPI", p.payoutUpi ?? ""]] as const).map(([k, val]) => <div key={k}><dt className="text-xs text-mute">{k}</dt><dd className="font-medium break-all">{val || "—"}</dd></div>)}</dl>)}
          </Card>}
          {myPlayerId && <PlayerTransfers />}
          {myPlayerId && <div ref={chatRef} id="chat" className="scroll-mt-20"><Card title="Chat with us" sub="Send messages and screenshots, and share the UPI ID you want payouts sent to" actions={unread > 0 && <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-500/20 text-orange-700 dark:text-orange-300 px-2.5 py-0.5 text-xs font-semibold" aria-live="polite"><span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />{unread} new</span>}>{live ? <Chat playerId={myPlayerId} as="player" /> : <p className="text-mute">Demo copy: chat works on the live site.</p>}</Card></div>}
          <Card title="Weekly rakeback" sub="Final = gross rakeback − credits taken that week ± adjustments" pad={false}>
            <Table head={["Week", "Rake", "Rate", "Gross", "Credits", "Final settlement", "Status"]} empty="No approved weeks yet."
              rows={calcs.map((c) => [weekLabel(c.weekStart), inr(c.rake), c.pct + "%", inr(c.gross), c.credits ? "−" + inr(c.credits) : "—", <strong key="n">{inr(owed.finalFor(c))}</strong>, <Status key="s" s={c.status} />])} />
          </Card>
          <Card title="Freebies & bonuses received" sub="Rakeback, freebies and other bonuses given to you" pad={false}>
            <Table head={["Date", "Type", "Amount", "Note"]} empty="No freebies or bonuses yet."
              rows={bonuses.map((b) => [d(b.given_at), label(b.kind), <strong key="a">{inr(b.amount)}</strong>, b.note || "—"])} />
          </Card>
          <Card title="My payments" pad={false}>
            <Table head={["Payment", "Amount", "Reference", "Time", "Status"]} empty="No payments yet."
              rows={db.payments.map((x) => [x.code, inr(x.amount), <span key="u" className="font-mono">{mask(x.utr)}</span>, dt(x.paymentTs), <Status key="s" s={x.status} />])} />
          </Card>
          <Card title="My credits" pad={false}>
            <Table head={["Date", "Amount", "Reason"]} empty="No credits." rows={db.credits.map((c) => [d(c.date), inr(c.amount), c.reason])} />
          </Card>
          <Card title="Payment accounts" sub="Send payments only to these active accounts" pad={false}>
            <Table head={["Name", "Identifier"]} empty="None available." rows={accounts.map((a) => [a.name, <span key="i" className="font-mono">{a.identifier}</span>])} />
          </Card>
          <Card title="Support tickets" pad={false}>
            <Table head={["Ticket", "Issue", "Status"]} empty="No tickets." rows={db.tickets.map((t) => [t.code, t.subject, label(t.status)])} />
          </Card>
        </div>
      </main>
    </div>
  );
}
