"use client";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { inr } from "@/lib/format";

/** Loaded on demand so the heavy chart library never slows the first paint of the dashboard. */
export default function RakeChart({ data }: { data: { name: string; rake: number }[] }) {
  return (
    <div className="h-56"><ResponsiveContainer width="100%" height="100%"><BarChart data={data}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgb(var(--line))" /><XAxis dataKey="name" tick={{ fontSize: 11 }} stroke="rgb(var(--mute))" /><YAxis tick={{ fontSize: 11 }} stroke="rgb(var(--mute))" width={44} /><Tooltip formatter={(v: number) => inr(v)} /><Bar dataKey="rake" fill="rgb(var(--brand))" radius={[4, 4, 0, 0]} isAnimationActive={false} /></BarChart></ResponsiveContainer></div>
  );
}
