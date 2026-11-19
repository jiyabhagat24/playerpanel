"use client";
import { useMemo, useState } from "react";
import { FileUp } from "lucide-react";
import { useStore } from "@/lib/store";
import { abc, dt, inr } from "@/lib/format";
import { guessColumns, parseAmount, parseCsv, parseIstDate } from "@/lib/statement";
import { ErrorText, Overlay } from "./ui";

type Cols = { utr: number; amount: number; date: number; time: number };
const KEY = "ops-statement-cols:";

/** Upload a UPI/bank statement (CSV): adds bank records and verifies every waiting payment that now matches exactly. */
export default function StatementImport() {
  const { db, importStatement, notify } = useStore();
  const accounts = abc(db.accounts.filter((a) => a.status === "active"));
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<string[][]>([]); const [fileName, setFileName] = useState("");
  const [cols, setCols] = useState<Cols>({ utr: -1, amount: -1, date: -1, time: -1 });
  const [acct, setAcct] = useState(accounts[0]?.id ?? "");
  const [err, setErr] = useState(""); const [result, setResult] = useState<{ added: number; skipped: number; verified: string[]; confirmed: string[]; missing: string[] } | null>(null);
  const header = rows[0] ?? [];

  const load = async (file?: File) => {
    setErr(""); setResult(null);
    if (!file) return;
    if (!/\.csv$/i.test(file.name)) { setErr("Upload the statement as a CSV file. In Excel or Google Sheets: File → Download / Save as → CSV."); return; }
    const r = parseCsv(await file.text());
    if (r.length < 2) { setErr("This file has no rows."); return; }
    setRows(r); setFileName(file.name);
    let saved: (Cols & { acct?: string }) | null = null; try { saved = JSON.parse(localStorage.getItem(KEY + r[0].join("|")) ?? "null"); } catch {}
    setCols(saved ?? guessColumns(r[0]));
    if (saved?.acct && accounts.some((a) => a.id === saved!.acct)) setAcct(saved.acct);
  };

  const parsed = useMemo(() => rows.slice(1).map((r) => ({
    utr: (r[cols.utr] ?? "").replace(/\s/g, ""), amount: parseAmount(r[cols.amount] ?? ""),
    ts: parseIstDate(r[cols.date] ?? "", cols.time >= 0 ? r[cols.time] ?? "" : ""),
  })), [rows, cols]);
  const usable = parsed.filter((x) => x.utr.length >= 6 && x.amount > 0 && x.ts);
  const ready = cols.utr >= 0 && cols.amount >= 0 && cols.date >= 0 && acct && usable.length > 0;

  const run = () => {
    try { localStorage.setItem(KEY + header.join("|"), JSON.stringify({ ...cols, acct })); } catch {}
    const r = importStatement(usable.map((x) => ({ accountId: acct, utr: x.utr, amount: x.amount, ts: x.ts! })));
    if (!r.ok) { setErr((r as { error: string }).error); return; }
    setResult({ added: r.added ?? 0, skipped: r.skipped ?? 0, verified: r.verified ?? [], confirmed: r.confirmed ?? [], missing: r.missing ?? [] });
    notify(r.missing?.length ? `Statement imported · ${r.missing.length} accepted payments NOT in the statement` : "Statement imported");
  };
  const reset = () => { setRows([]); setFileName(""); setResult(null); setErr(""); };
  const pick = (k: keyof Cols, label: string, optional?: boolean) => (
    <label><span className="label">{label}</span>
      <select className="input" value={cols[k]} onChange={(e) => setCols({ ...cols, [k]: Number(e.target.value) })}>
        <option value={-1}>{optional ? "Not in this file" : "Choose a column…"}</option>
        {header.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
      </select></label>);

  return (<>
    <button className="btn" onClick={() => { reset(); setOpen(true); }}><FileUp size={14} aria-hidden />Upload statement</button>
    {open && (
      <Overlay title="Upload UPI / bank statement" onClose={() => setOpen(false)} wide>
        {!rows.length ? (
          <div className="grid gap-3">
            <p className="text-mute">Download the statement (CSV) from your UPI business app or bank, then upload it here. New money received is added as bank records, and every waiting payment that now matches exactly (UTR, amount, account and time) is verified automatically.</p>
            <label className="glass-chip rounded-2xl p-6 text-center cursor-pointer hover:text-ink text-mute">
              <FileUp size={22} className="mx-auto mb-2" aria-hidden /><span className="font-semibold text-ink">Choose statement file (.csv)</span>
              <input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { load(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            <ErrorText text={err} />
          </div>
        ) : result ? (
          <div className="grid gap-3">
            <p className="text-[15px]"><b>{result.added}</b> new bank records added{result.skipped ? <>, <b>{result.skipped}</b> skipped (already recorded or not money received)</> : null}.</p>
            {result.confirmed.length > 0 && <p className="text-[15px]"><b className="text-emerald-600 dark:text-emerald-400">{result.confirmed.length} accepted payments confirmed:</b> {result.confirmed.join(", ")}</p>}
            {result.missing.length > 0 && <p className="text-[15px] rounded-xl px-3 py-2 bg-red-500/10 text-red-700 dark:text-red-300"><b>{result.missing.length} accepted payments are NOT in this statement:</b> {result.missing.join(", ")}. They are listed on Verification under "Not in bank statement".</p>}
            <p className="text-[15px]">{result.verified.length ? <><b className="text-emerald-600 dark:text-emerald-400">{result.verified.length} payments verified automatically:</b> {result.verified.join(", ")}</> : "No waiting payments matched exactly."}</p>
            <div className="flex justify-end gap-2"><button className="btn" onClick={reset}>Upload another</button><button className="btn btn-primary" onClick={() => setOpen(false)}>Done</button></div>
          </div>
        ) : (
          <div className="grid gap-4">
            <p className="text-mute text-[13px]"><b className="text-ink">{fileName}</b> · {rows.length - 1} rows. Check the columns below; the panel remembers them for this kind of file.</p>
            <label><span className="label">Which UPI account is this statement for?</span>
              <select className="input" value={acct} onChange={(e) => setAcct(e.target.value)}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.identifier}</option>)}</select></label>
            <div className="grid grid-cols-2 gap-3">
              {pick("utr", "UTR / reference column")}
              {pick("amount", "Amount received (credit) column")}
              {pick("date", "Date column")}
              {pick("time", "Time column (if separate)", true)}
            </div>
            <div className="rounded-2xl border border-line/60 overflow-hidden">
              <div className="text-xs text-mute px-3 py-2 border-b border-line/60">Preview: first 5 rows as the panel reads them</div>
              {parsed.slice(0, 5).map((x, i) => (
                <div key={i} className="flex flex-wrap gap-x-4 gap-y-0.5 px-3 py-2 text-[13px] border-t border-line/40 first:border-0 tabular-nums">
                  <span className="font-mono">{x.utr || "no UTR"}</span><span>{x.amount ? inr(x.amount) : <span className="text-mute">not money received</span>}</span><span className="text-mute">{x.ts ? dt(x.ts) : "date not understood"}</span>
                </div>))}
            </div>
            <p className="text-[13px]"><b>{usable.length}</b> rows ready to import{parsed.length - usable.length ? <span className="text-mute"> · {parsed.length - usable.length} skipped (payments out, or missing UTR/date)</span> : null}</p>
            <ErrorText text={err} />
            <div className="flex justify-end gap-2"><button className="btn" onClick={reset}>Choose another file</button><button className="btn btn-primary" disabled={!ready} onClick={run}>Import {usable.length} rows and match</button></div>
          </div>
        )}
      </Overlay>
    )}
  </>);
}
