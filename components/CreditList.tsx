"use client";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { sumMoney } from "@/lib/calc";
import { bizDay, bizDayEnd, inr } from "@/lib/format";
import { PLAYER_GROUPS } from "@/lib/types";
import { Card } from "./ui";

const ordinal = (n: number) => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th");
const longDate = (day: string) => { const d = new Date(day + "T00:00:00"); return `${ordinal(d.getDate())} ${d.toLocaleDateString("en-IN", { month: "long" })}, ${d.getFullYear()}`; };

/** Credit list per group as of a business day's close: what each player still owes from credits taken. */
export default function CreditList() {
  const { db } = useStore();
  const [day, setDay] = useState(bizDay());
  const end = bizDayEnd(day);
  // Same rule as Day closing: a credit is cleared once the week it belongs to was settled before the day closed.
  const cleared = (c: { playerId: string; date: string }) => {
    const calc = db.calcs.find((x) => x.playerId === c.playerId && c.date >= x.weekStart && c.date <= x.weekEnd);
    const s = calc && db.settlements.find((x) => x.calcId === calc.id && x.settledAt);
    return !!s && s.settledAt! < end;
  };
  // One row per person per group. A credit to a typed name (agent, in-house, "Club expense") is not a player, so no
  // weekly settlement clears it: it stays pending until an admin deletes it.
  const byKey = new Map<string, { key: string; name: string; group: string; first: string; owed: number }>();
  for (const c of db.credits.filter((c) => c.status === "approved" && c.date <= day)) {
    const g = c.group ?? "daily";
    const name = c.playerId ? db.players.find((p) => p.id === c.playerId)?.name ?? "Unknown player" : c.holderName ?? "—";
    const key = g + "|" + (c.playerId || "name:" + name.trim().toLowerCase());
    const r = byKey.get(key) ?? { key, name, group: g, first: c.createdAt, owed: 0 };
    if (c.createdAt < r.first) r.first = c.createdAt;
    if (!(c.playerId && cleared(c))) r.owed = sumMoney([r.owed, c.amount]);
    byKey.set(key, r);
  }
  const rows = [...byKey.values()].sort((a, b) => a.first.localeCompare(b.first));
  const groups = PLAYER_GROUPS.map(([g, label]) => {
    const list = rows.filter((r) => r.group === g);
    return { g, label, list, total: sumMoney(list.map((r) => r.owed)) };
  });
  const total = sumMoney(rows.map((r) => r.owed));
  const title = `Credit list - ${longDate(day)}`;


  return (
    <Card title={title} sub={`Pending credit per person at the close of this day · ${rows.length} people · ${inr(total)} in total`}
      actions={<input type="date" className="input !w-auto" value={day} max={bizDay()} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label="Credit list day" />}>
      {!rows.length ? <p className="text-mute py-6 text-center">No credits given up to this day.</p> : (
        <div className="grid gap-4 md:grid-cols-2">
          {groups.map((x) => (
            <section key={x.g} className="glass-chip rounded-[20px] p-4">
              <div className="flex items-baseline justify-between gap-2 mb-2">
                <h3 className="font-display font-semibold">{x.label}</h3>
                <span className="text-xs text-mute tabular-nums">{x.list.length} · {inr(x.total)}</span>
              </div>
              {x.list.length ? (
                <ol className="space-y-0.5">
                  {x.list.map((r, i) => (
                    <li key={r.key} className="flex items-baseline gap-2 py-1 border-t border-line/40 first:border-0">
                      <span className="w-6 text-right text-mute tabular-nums text-xs">{i + 1}.</span>
                      <span className="flex-1 truncate">{r.name}</span>
                      <span className={`tabular-nums font-semibold ${r.owed > 0 ? "" : "text-mute font-normal"}`}>{inr(r.owed)}</span>
                    </li>))}
                </ol>
              ) : <p className="text-xs text-mute">No credits in this group.</p>}
            </section>
          ))}
        </div>
      )}
    </Card>
  );
}
