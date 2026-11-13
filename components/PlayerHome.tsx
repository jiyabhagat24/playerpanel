"use client";
import { Hexagon, Moon, Sun } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Card, PageHeader, Stat, Status, Table } from "./ui";
import { useStore } from "@/lib/store";
import { sumMoney } from "@/lib/calc";
import { supabase } from "@/lib/supabase";
import { useOwedCtx } from "@/components/OwedProvider";
import { Chat } from "./Chat";
import { d, dt, inr, label, mask, weekLabel } from "@/lib/format";

/** Read-only view for the "player" role. Row-level security already limits the data to the player's own rows. */
export default function PlayerHome() {
  const { db, me, myPlayerId, signOut } = useStore();
  const owed = useOwedCtx();
  const [dark, setDark] = useState(false);
  const themeReady = useRef(false);
  useEffect(() => { setDark(document.documentElement.classList.contains("dark")); }, []);
  useEffect(() => { if (!themeReady.current) { themeReady.current = true; return; } document.documentElement.classList.toggle("dark", dark); try { localStorage.setItem("ops-theme", dark ? "dark" : "light"); } catch {} }, [dark]);
  const p = db.players.find((x) => x.id === myPlayerId);
  const deposits = sumMoney(db.payments.filter((x) => x.status === "verified").map((x) => x.amount));
  const calcs = [...db.calcs].sort((a, b) => b.weekStart.localeCompare(a.weekStart));
  const settled = sumMoney(calcs.filter((c) => c.status === "settled").map((c) => owed.payoutOf(owed.finalFor(c), c.id)));
  const youOwe = myPlayerId ? owed.owedNow(myPlayerId) : 0;
  const weOwe = myPlayerId ? owed.refundDue(myPlayerId) : 0;
  const credits = sumMoney(db.credits.map((c) => c.amount));
  const accounts = db.accounts.filter((a) => a.status === "active");
  const [bonuses, setBonuses] = useState<{ id: string; kind: string; amount: number; note: string | null; given_at: string }[]>([]);
  useEffect(() => { supabase?.from("bonuses").select("id,kind,amount,note,given_at").order("given_at", { ascending: false }).then(({ data }) => setBonuses((data ?? []).map((b) => ({ ...b, amount: Number(b.amount) })))); }, []);
  const bonusTotal = sumMoney(bonuses.map((b) => b.amount));

  return (
    <div className="min-h-screen">
      <header className="h-14 border-b border-line bg-panel flex items-center justify-between px-4 lg:px-6">
        <div className="flex items-center gap-2.5"><span className="grid place-items-center h-8 w-8 rounded-lg bg-brand text-white"><Hexagon size={16} /></span><strong>PlayerOps</strong><span className="text-mute">· My account</span></div>
        <div className="flex items-center gap-2"><span className="text-mute hidden sm:inline">{me.name}</span>
          <button className="btn !px-2" aria-label="Toggle theme" onClick={() => setDark(!dark)}>{dark ? <Sun size={15} /> : <Moon size={15} />}</button>
          <button className="btn" onClick={signOut}>Sign out</button></div>
      </header>
      <main className="p-4 lg:p-6 max-w-5xl mx-auto">
        <PageHeader title={p ? p.name : "My account"} desc={p ? `${p.code} · ClubGG ${p.clubggId || "—"} · Joined ${d(p.createdAt)}` : ""} />
        <div className="grid gap-3 grid-cols-2 lg:grid-cols-4 mb-5">
          <Stat label="Rakeback %" value={(p?.rakebackPct ?? 0) + "%"} hint="Your share of the rake" />
          <Stat label="Verified deposits" value={inr(deposits)} hint="Money you added that we confirmed" />
          <Stat label="Credits taken" value={inr(credits)} hint="Advances you took" />
          <Stat label="Total paid out to you" value={inr(settled)} hint="Rakeback we have paid you" />
          <Stat label="You owe us" value={inr(youOwe)} tone={youOwe > 0 ? "text-red-600 dark:text-red-400" : ""} hint="Money you still owe us" />
          {weOwe > 0 && <Stat label="We owe you" value={inr(weOwe)} tone="text-amber-600 dark:text-amber-300" hint="Money we still owe you" />}
          <Stat label="Freebies & bonuses" value={inr(bonusTotal)} hint="Total bonuses you got" />
        </div>
        <div className="space-y-4">
          {myPlayerId && <Card title="Chat with us" sub="Send messages and screenshots, and share the UPI ID you want payouts sent to"><Chat playerId={myPlayerId} as="player" /></Card>}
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
