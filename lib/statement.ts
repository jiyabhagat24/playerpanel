/** Reading UPI/bank statement CSV files. Every app exports a different layout, so the user picks the columns. */

/** CSV with quoted fields, commas or semicolons, \r\n or \n. Returns rows of cells. */
export function parseCsv(text: string): string[][] {
  const t = text.replace(/^﻿/, "");
  const sep = (t.split("\n")[0].match(/;/g)?.length ?? 0) > (t.split("\n")[0].match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = []; let row: string[] = []; let cell = ""; let q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell.trim()); cell = ""; }
    else if (ch === "\n") { row.push(cell.trim()); rows.push(row); row = []; cell = ""; }
    else if (ch !== "\r") cell += ch;
  }
  if (cell || row.length) { row.push(cell.trim()); rows.push(row); }
  return rows.filter((r) => r.some((c) => c !== ""));
}

/** "₹ 5,000.00 CR" -> 5000. Debits ("DR", "-") come back as 0 so they are skipped. */
export function parseAmount(v: string): number {
  if (!v) return 0;
  if (/\bdr\b|debit/i.test(v) || /^\s*-/.test(v)) return 0;
  const n = Number(v.replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/**
 * Date (and optional separate time) to an ISO timestamp in IST. Handles 16/11/2026, 16-11-2026, 2026-11-16,
 * 16 Nov 2026, 16-Nov-26, with times like 18:02, 18:02:33, 6:02 PM. Day comes before month (Indian format).
 */
export function parseIstDate(date: string, time = ""): string | null {
  const s = `${date} ${time}`.trim().replace(/,/g, " ").replace(/\s+/g, " ");
  let y = 0, m = 0, d = 0;
  let r = s.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (r) { y = +r[1]; m = +r[2]; d = +r[3]; }
  else if ((r = s.match(/(\d{1,2})[-/. ]([A-Za-z]{3,9})[-/. ,]*(\d{2,4})/))) { d = +r[1]; m = MONTHS.indexOf(r[2].slice(0, 3).toLowerCase()) + 1; y = +r[3]; }
  else if ((r = s.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/))) { d = +r[1]; m = +r[2]; y = +r[3]; }
  else return null;
  if (y < 100) y += 2000;
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  let hh = 12, mi = 0, ss = 0; // no time given: midday, so the time check flags it for a human instead of silently matching
  const tm = s.slice(s.indexOf(r[0]) + r[0].length).match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?/i) ?? s.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?/i);
  if (tm) {
    hh = +tm[1]; mi = +tm[2]; ss = +(tm[3] ?? 0);
    if (tm[4]) { const pm = tm[4].toLowerCase() === "pm"; if (hh === 12) hh = pm ? 12 : 0; else if (pm) hh += 12; }
  }
  const p2 = (n: number) => String(n).padStart(2, "0");
  const iso = new Date(`${y}-${p2(m)}-${p2(d)}T${p2(hh)}:${p2(mi)}:${p2(ss)}+05:30`);
  return Number.isNaN(+iso) ? null : iso.toISOString();
}

/** Guess which column is which from the header row (user can change it). */
export function guessColumns(header: string[]) {
  const find = (re: RegExp) => header.findIndex((h) => re.test(h));
  return {
    utr: find(/utr|ref(erence)?\s*(no|number|id)?|rrn|transaction\s*id|txn\s*id|upi\s*ref/i),
    amount: (() => { const cr = find(/credit|deposit|cr\.?\s*amount|received/i); return cr >= 0 ? cr : find(/amount|amt/i); })(),
    date: find(/date|time|txn\s*date|value\s*date/i),
    time: header.findIndex((h, i) => /^time$|txn\s*time/i.test(h) && i !== find(/date/i)),
  };
}
