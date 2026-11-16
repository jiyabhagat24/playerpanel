"use client";
import { useEffect, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { label } from "@/lib/format";
import { useStore } from "@/lib/store";

const TONES: Record<string, string> = {
  green: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  amber: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  red: "bg-red-500/15 text-red-700 dark:text-red-300",
  blue: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  violet: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  gray: "bg-slate-500/15 text-slate-600 dark:text-slate-300",
};
const STATUS_TONE: Record<string, string> = {
  pending: "amber", under_review: "blue", verified: "green", rejected: "red", duplicate: "violet", mismatch: "red",
  approved: "blue", settled: "green", active: "green", inactive: "gray", open: "amber", in_progress: "blue", waiting: "violet",
  resolved: "green", disabled: "gray", rejected_: "red",
};
export const Badge = ({ tone, children }: { tone?: string; children: ReactNode }) => (
  <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium whitespace-nowrap ${TONES[tone ?? "gray"]}`}><span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />{children}</span>
);
export const Status = ({ s }: { s: string }) => <Badge tone={STATUS_TONE[s] ?? "gray"}>{label(s)}</Badge>;

export const PageHeader = ({ title, desc, actions }: { title: string; desc?: string; actions?: ReactNode }) => (
  <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
    <div><h1 className="text-2xl font-semibold tracking-tight">{title}</h1>{desc && <p className="text-mute mt-0.5">{desc}</p>}</div>
    <div className="flex gap-2 flex-wrap">{actions}</div>
  </div>
);
export const Card = ({ title, sub, actions, children, pad = true }: { title?: string; sub?: string; actions?: ReactNode; children: ReactNode; pad?: boolean }) => (
  <section className="card">
    {title && <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-2"><div><h2 className="font-semibold text-[15px] tracking-tight">{title}</h2>{sub && <p className="text-mute text-xs">{sub}</p>}</div>{actions}</div>}
    <div className={pad ? "p-5 pt-2" : ""}>{children}</div>
  </section>
);
export const Stat = ({ label: l, value, hint, tone }: { label: string; value: ReactNode; hint?: string; tone?: string }) => (
  <div className="card p-5 relative overflow-hidden">
    <span className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-brand/70 to-transparent" />
    <div className="text-mute text-[12.5px] font-medium">{l}</div>
    <div className={`text-[26px] leading-8 font-semibold mt-1.5 tracking-tight tabular-nums ${tone ?? ""}`}>{value}</div>
    {hint && <div className="text-mute text-xs mt-1">{hint}</div>}
  </div>
);
export const Empty = ({ text }: { text: string }) => <div className="text-center text-mute py-10">{text}</div>;

export function Table({ head, rows, empty = "No records." }: { head: string[]; rows: ReactNode[][]; empty?: string }) {
  if (!rows.length) return <Empty text={empty} />;
  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead><tr>{head.map((h, i) => <th key={i} className="th">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className="hover:bg-panel2/70 transition-colors">{r.map((c, j) => <td key={j} className="td">{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export function Overlay({ title, onClose, children, wide, side }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; side?: boolean }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  return (
    <div className={`fixed inset-0 z-50 flex ${side ? "justify-end" : "items-center justify-center p-4"} bg-black/40`} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-label={title} className={`bg-panel border border-line shadow-2xl flex flex-col ${side ? "h-full w-full max-w-[640px]" : `rounded-xl max-h-[90vh] w-full ${wide ? "max-w-2xl" : "max-w-md"}`}`}>
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-line"><h2 className="font-semibold">{title}</h2><button aria-label="Close" className="btn !px-2" onClick={onClose}><X size={14} /></button></div>
        <div className="p-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export const Field = ({ label: l, children, span }: { label: string; children: ReactNode; span?: boolean }) => (
  <label className={span ? "col-span-2" : ""}><span className="label">{l}</span>{children}</label>
);

/** Runs an action, shows the toast on success or an inline error on failure. */
export function useAct() {
  const { notify } = useStore();
  const [err, setErr] = useState("");
  const run = (r: { ok: boolean; error?: string }, msg: string, after?: () => void) => {
    if (r.ok) { setErr(""); notify(msg); after?.(); } else setErr((r as { error: string }).error);
    return r.ok;
  };
  return { err, setErr, run };
}
export const ErrorText = ({ text }: { text: string }) => (text ? <p role="alert" className="text-red-600 dark:text-red-400 text-xs mt-2">{text}</p> : null);

export function Confirm({ title, body, confirm, onConfirm, onClose, danger }: { title: string; body: ReactNode; confirm: string; onConfirm: () => string | void; onClose: () => void; danger?: boolean }) {
  const [err, setErr] = useState("");
  return (
    <Overlay title={title} onClose={onClose}>
      <div className="text-mute">{body}</div>
      <ErrorText text={err} />
      <div className="flex justify-end gap-2 mt-5">
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className={`btn btn-primary ${danger ? "!bg-red-600 !border-red-600" : ""}`} onClick={() => { const e = onConfirm(); if (e) setErr(e); else onClose(); }}>{confirm}</button>
      </div>
    </Overlay>
  );
}
