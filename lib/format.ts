export const inr = (n: number) =>
  (n < 0 ? "-" : "") + "₹" + Math.abs(n).toLocaleString("en-IN", { maximumFractionDigits: 2, minimumFractionDigits: Number.isInteger(n) ? 0 : 2 });
export const dt = (s?: string | null) =>
  s ? new Date(s).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }) : "—";
export const d = (s?: string | null) =>
  s ? new Date(s.length === 10 ? s + "T00:00:00" : s).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "—";
export const ago = (s: string) => {
  const m = Math.max(0, Math.round((Date.now() - new Date(s).getTime()) / 60000));
  if (m < 60) return m + "m ago";
  if (m < 1440) return Math.round(m / 60) + "h ago";
  return Math.round(m / 1440) + "d ago";
};
export const mask = (u: string) => (u.length > 4 ? "••••" + u.slice(-4) : u);
export const label = (s: string) => s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
export const iso = (dte: Date) => dte.toISOString().slice(0, 10);
/** Monday of the week containing `date` (local), as YYYY-MM-DD. */
export function weekStartOf(date: Date) {
  const x = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diff = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - diff);
  return localIso(x);
}
export function localIso(x: Date) {
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
}
export function addDays(s: string, n: number) {
  const x = new Date(s + "T00:00:00");
  x.setDate(x.getDate() + n);
  return localIso(x);
}
export const weekLabel = (start: string) => `${d(start)} – ${d(addDays(start, 6))}`;
export const round2 = (n: number) => Math.round(Number((n * 100).toPrecision(15))) / 100;
/** The panel "day" starts at 12 PM IST and ends at 6 AM IST the next morning (13 Nov 12 PM to 14 Nov 6 AM is one day); anything from 6 AM to 12 PM is counted with the day that just ended. Returns that day's date (YYYY-MM-DD) for a timestamp. */
export const bizDay = (t: string | number | Date = Date.now()) => new Date(new Date(t).getTime() + (330 - 720) * 60000).toISOString().slice(0, 10);
/** ISO timestamp of when the current panel day began (12 PM IST). */
export const bizDayStart = () => new Date(`${bizDay()}T12:00:00+05:30`).toISOString();
/** ISO timestamp of the moment a panel day (YYYY-MM-DD) closes: 12 PM IST the next day. */
export const bizDayEnd = (day: string) => new Date(`${addDays(day, 1)}T12:00:00+05:30`).toISOString();

/** A to Z for dropdowns: people/accounts by name, [value, label] pairs by label, plain strings by themselves. */
export const abc = <T,>(xs: readonly T[]): T[] => {
  const key = (x: T) => (typeof x === "string" ? label(x) : Array.isArray(x) ? String(x[1]) : String((x as { name?: string }).name ?? ""));
  return [...xs].sort((a, b) => key(a).localeCompare(key(b), "en", { sensitivity: "base", numeric: true }));
};
