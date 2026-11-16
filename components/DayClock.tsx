"use client";
import { useEffect, useState } from "react";
import { bizDay } from "@/lib/format";

/** The club's business day runs 12 PM to 6 AM IST; shows which day is open now. */
export default function DayClock() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => { setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(t); }, []);
  if (now === null) return <div className="h-[58px]" />;
  const d = new Date(now);
  const h = ((d.getUTCHours() * 60 + d.getUTCMinutes() + 330) % 1440) / 60;
  const open = h >= 12 || h < 6;
  const day = new Date(bizDay(now) + "T00:00:00").toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
  return (
    <div className="rounded-xl border border-line bg-panel2/60 px-3 py-2.5">
      <div className="eyebrow !text-[10px]">Business day</div>
      <div className="flex items-center gap-2 mt-1">
        <span className={`h-2 w-2 rounded-full ${open ? "bg-emerald-500 shadow-[0_0_0_3px_rgb(16_185_129/.18)]" : "bg-mute/50"}`} aria-hidden />
        <span className="font-display font-semibold text-[15px] tracking-[-0.01em]">{day}</span>
        <span className="ml-auto text-[11.5px] text-mute">{open ? "closes 6:00 AM" : "opens 12:00 PM"}</span>
      </div>
    </div>
  );
}
