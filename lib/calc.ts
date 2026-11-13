import type { Calc, DB } from "./types";
import { addDays } from "./format";

/**
 * The ONLY place money maths lives. Everything is done in whole paise (integers), so 0.1 + 0.2 style
 * float drift can never leak into a total, and results match Postgres numeric(12,2) exactly.
 */
export const toPaise = (n: number) => Math.round(Number((n * 100).toPrecision(15)));
export const money = (n: number) => toPaise(n) / 100;
export const sumMoney = (xs: number[]) => xs.reduce((s, x) => s + toPaise(x), 0) / 100;
/** amount × pct%, rounded half-up to the paisa (same as Postgres round(amount * pct / 100, 2) for non-negative values). */
export function pctOf(amount: number, pct: number) {
  const a = toPaise(amount), p = Math.round(Number((pct * 100).toPrecision(15)));
  return Math.floor((a * p + 5000) / 10000) / 100;
}

export const inWeek = (date: string, wk: string) => date >= wk && date <= addDays(wk, 6);
export const creditsFor = (db: Pick<DB, "credits">, playerId: string, wk: string) =>
  sumMoney(db.credits.filter((c) => c.playerId === playerId && c.status === "approved" && inWeek(c.date, wk)).map((c) => c.amount));

export interface Figures { rake: number; pct: number; gross: number; credits: number; net: number }
/** Fresh figures for one player-week from the current rake, rate and credits. */
export function figures(db: DB, playerId: string, wk: string): Figures {
  const rake = db.rake.find((r) => r.playerId === playerId && r.weekStart === wk)?.rake ?? 0;
  const pct = db.players.find((p) => p.id === playerId)?.rakebackPct ?? 0;
  const gross = pctOf(rake, pct);
  const credits = creditsFor(db, playerId, wk);
  return { rake: money(rake), pct, gross, credits, net: money(gross - credits) };
}

export const isLocked = (c?: Calc) => !!c && (c.status === "approved" || c.status === "settled");

export interface WeekRow extends Figures { playerId: string; calc?: Calc }
/** What to show for a player-week: approved/settled weeks show their frozen numbers, everything else is live. */
export function rowFor(db: DB, playerId: string, wk: string): WeekRow {
  const calc = db.calcs.find((c) => c.playerId === playerId && c.weekStart === wk);
  if (calc && isLocked(calc)) return { playerId, calc, rake: calc.rake, pct: calc.pct, gross: calc.gross, credits: calc.credits, net: calc.net };
  return { playerId, calc, ...figures(db, playerId, wk) };
}
/** Every player with rake, an approved credit, or a saved calculation in the week (a credit with no rake still has to be settled). */
export const weekPlayerIds = (db: DB, wk: string): string[] => [...new Set([
  ...db.rake.filter((r) => r.weekStart === wk).map((r) => r.playerId),
  ...db.credits.filter((x) => x.status === "approved" && inWeek(x.date, wk)).map((x) => x.playerId),
  ...db.calcs.filter((x) => x.weekStart === wk).map((x) => x.playerId),
])];
export const weekRows = (db: DB, wk: string): WeekRow[] => weekPlayerIds(db, wk).map((id) => rowFor(db, id, wk));

/** Re-stamp an unapproved calculation with live figures. Returns true if anything changed. */
export function refreshCalc(db: DB, calc: Calc): boolean {
  if (isLocked(calc)) return false;
  const f = figures(db, calc.playerId, calc.weekStart);
  const changed = f.rake !== calc.rake || f.pct !== calc.pct || f.gross !== calc.gross || f.credits !== calc.credits || f.net !== calc.net;
  if (changed) Object.assign(calc, f);
  return changed;
}

/** A settled week's final figure once adjustments are counted. */
export const finalOf = (net: number, adjustments: number) => money(net + adjustments);
/**
 * A player's position: shortfalls from approved weeks, less repayments and deductions, plus refunds we paid back.
 * Positive = the player owes us. Negative = we owe them a refund. Mirrors Postgres owed_position().
 */
export const positionOf = (shortfalls: number[], cleared: number, refunded: number) => money(sumMoney(shortfalls) - cleared + refunded);
