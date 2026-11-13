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
