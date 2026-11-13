"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { addDays, weekLabel, weekStartOf } from "@/lib/format";

export const currentWeek = () => weekStartOf(new Date());

export function WeekPicker({ value, onChange }: { value: string; onChange: (w: string) => void }) {
  return (
    <div className="inline-flex items-center gap-1">
      <button className="btn !px-2" aria-label="Previous week" onClick={() => onChange(addDays(value, -7))}><ChevronLeft size={14} /></button>
      <div className="h-8 px-3 grid place-items-center rounded-lg border border-line bg-panel font-medium min-w-[150px] justify-center">{weekLabel(value)}</div>
      <button className="btn !px-2" aria-label="Next week" onClick={() => onChange(addDays(value, 7))}><ChevronRight size={14} /></button>
      <button className="btn" onClick={() => onChange(currentWeek())}>This week</button>
    </div>
  );
}
