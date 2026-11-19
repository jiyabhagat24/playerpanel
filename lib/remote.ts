import type { SupabaseClient } from "@supabase/supabase-js";
import type { DB } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;
const n = (v: any) => (v === null || v === undefined ? 0 : Number(v));
const s = (v: any) => (v === null || v === undefined ? "" : String(v));

interface Spec {
  table: string;
  list: (db: DB) => any[];
  to: (x: any, db: DB) => Row;
  from: (r: Row) => any;
  appendOnly?: boolean;
  conflict?: string;
}

const SPECS: Spec[] = [
  { table: "admins", list: (d) => d.admins,
    to: (a) => ({ id: a.id, name: a.name, email: a.email, role: a.role, status: a.status, created_at: a.createdAt }),
    from: (r) => ({ id: r.id, name: r.name, email: r.email, role: r.role, status: r.status, createdAt: r.created_at, removedAt: r.removed_at ?? null, chatName: r.chat_name ?? null }) },
  { table: "players", list: (d) => d.players,
    to: (p) => ({ id: p.id, player_code: p.code, name: p.name, instagram_username: p.instagram, phone: p.phone || null, clubgg_id: p.clubggId || null, rakeback_percentage: p.rakebackPct, status: p.status, notes: p.notes || null, created_at: p.createdAt, payout_upi: p.payoutUpi || null }),
    from: (r) => ({ id: r.id, code: r.player_code, name: r.name, instagram: r.instagram_username, phone: s(r.phone), clubggId: s(r.clubgg_id), rakebackPct: n(r.rakeback_percentage), status: r.status, notes: s(r.notes), createdAt: r.created_at, hasLogin: !!r.auth_user_id, deletedAt: r.deleted_at ?? null, payoutUpi: s(r.payout_upi) }) },
  { table: "payment_accounts", list: (d) => d.accounts,
    to: (a) => ({ id: a.id, account_name: a.name, payment_identifier: a.identifier, status: a.status }),
    from: (r) => ({ id: r.id, name: r.account_name, identifier: r.payment_identifier, status: r.status }) },
  { table: "payments", list: (d) => d.payments,
    to: (p) => ({ id: p.id, code: p.code, player_id: p.playerId, payment_account_id: p.accountId || null, amount: p.amount || null, utr_reference: p.utr || null, source: p.source ?? "staff", payment_timestamp: p.paymentTs, proof_url: p.proofUrl, paid_to: p.paidTo ?? null, proof_suspect: p.proofSuspect, status: p.status, verified_by: p.verifiedBy, verified_at: p.verifiedAt, rejection_reason: p.rejectionReason || null, created_at: p.createdAt }),
    from: (r) => ({ id: r.id, code: r.code ?? "PAY-" + String(r.id).slice(0, 6).toUpperCase(), playerId: r.player_id, accountId: s(r.payment_account_id), amount: n(r.amount), utr: s(r.utr_reference), source: r.source ?? "staff", paymentTs: r.payment_timestamp, proofUrl: r.proof_url, paidTo: r.paid_to ?? null, proofSuspect: !!r.proof_suspect, status: r.status, verifiedBy: r.verified_by, verifiedAt: r.verified_at, rejectionReason: s(r.rejection_reason), createdAt: r.created_at, log: [] }) },
  { table: "merchant_transactions", list: (d) => d.merchant,
    to: (t) => ({ id: t.id, payment_account_id: t.accountId || null, utr_reference: t.utr, amount: t.amount, txn_timestamp: t.ts, used_by_payment_id: t.usedBy }),
    from: (r) => ({ id: r.id, accountId: s(r.payment_account_id), utr: r.utr_reference, amount: n(r.amount), ts: r.txn_timestamp, usedBy: r.used_by_payment_id }) },
  { table: "rake_records", list: (d) => d.rake,
    to: (r) => ({ id: r.id, player_id: r.playerId, period_start: r.weekStart, period_end: r.weekEnd, rake_amount: r.rake }),
    from: (r) => ({ id: r.id, playerId: r.player_id, weekStart: r.period_start, weekEnd: r.period_end, rake: n(r.rake_amount) }) },
  { table: "credits", list: (d) => d.credits,
    to: (c) => ({ id: c.id, player_id: c.playerId || null, ...(c.group && c.group !== "daily" ? { credit_group: c.group } : {}), ...(c.holderName ? { holder_name: c.holderName } : {}), amount: c.amount, date: c.date, reason: c.reason, status: c.status, approved_by: c.approvedBy, notes: c.notes || null, created_at: c.createdAt }),
    from: (r) => ({ id: r.id, playerId: r.player_id ?? "", group: r.credit_group ?? undefined, holderName: s(r.holder_name) || undefined, amount: n(r.amount), date: r.date, reason: s(r.reason), status: r.status, approvedBy: r.approved_by, notes: s(r.notes), createdAt: r.created_at }) },
  { table: "rakeback_calculations", list: (d) => d.calcs,
    to: (c) => ({ id: c.id, player_id: c.playerId, period_start: c.weekStart, period_end: c.weekEnd, rake_amount: c.rake, rakeback_percentage: c.pct, gross_rakeback: c.gross, credit_amount: c.credits, net_settlement: c.net, status: c.status, calculated_at: c.calculatedAt }),
    from: (r) => ({ id: r.id, playerId: r.player_id, weekStart: r.period_start, weekEnd: r.period_end, rake: n(r.rake_amount), pct: n(r.rakeback_percentage), gross: n(r.gross_rakeback), credits: n(r.credit_amount), net: n(r.net_settlement), status: r.status, calculatedAt: r.calculated_at }) },
  { table: "settlements", list: (d) => d.settlements,
    to: (x) => ({ id: x.id, player_id: x.playerId, rakeback_calculation_id: x.calcId, amount: x.amount, status: x.settledAt ? "settled" : "approved", approved_by: x.approvedBy, settled_at: x.settledAt }),
    from: (r) => ({ id: r.id, playerId: r.player_id, calcId: r.rakeback_calculation_id, amount: n(r.amount), approvedBy: r.approved_by, settledAt: r.settled_at }) },
  { table: "ledger_entries", appendOnly: true, list: (d) => d.ledger,
    to: (l) => ({ id: l.id, player_id: l.playerId, type: l.type, amount: l.amount, reference_id: l.ref, description: l.description, created_by: l.by, created_at: l.at }),
    from: (r) => ({ id: r.id, playerId: r.player_id, type: r.type, amount: n(r.amount), ref: s(r.reference_id), description: s(r.description), by: r.created_by, at: r.created_at }) },
  { table: "support_tickets", list: (d) => d.tickets,
    to: (t) => ({ id: t.id, ticket_code: t.code, player_id: t.playerId, subject: t.subject, description: t.description || null, category: t.category, status: t.status, assigned_to: t.assignedTo, created_at: t.createdAt, updated_at: t.updatedAt }),
    from: (r) => ({ id: r.id, code: r.ticket_code, playerId: r.player_id, subject: r.subject, description: s(r.description), category: s(r.category), status: r.status, assignedTo: r.assigned_to, createdAt: r.created_at, updatedAt: r.updated_at }) },
  { table: "audit_logs", appendOnly: true, list: (d) => d.audit,
    to: (a) => ({ id: a.id, actor_id: a.actor, entity: a.entity, entity_id: a.entityId, action: a.action, old_value: a.oldValue || null, new_value: a.newValue || null, reason: a.reason || null, created_at: a.at }),
    from: (r) => ({ id: r.id, actor: r.actor_id, entity: r.entity, entityId: s(r.entity_id), action: r.action, oldValue: s(r.old_value), newValue: s(r.new_value), reason: s(r.reason), at: r.created_at }) },
];

const PAGE = 1000;
async function fetchAll(sb: SupabaseClient, table: string, order: string, max = Infinity) {
  const out: Row[] = [];
  for (let from = 0; from < max; from += PAGE) {
    const { data, error } = await sb.from(table).select("*").order(order, { ascending: false }).range(from, from + PAGE - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

// ponytail: only the newest rows of these ever-growing tables are loaded; add paging if older history is needed on screen.
const MAX: Record<string, number> = { audit_logs: 500, ledger_entries: 5000 };
const ORDER: Record<string, string> = { rake_records: "period_start", credits: "created_at", rakeback_calculations: "period_start", settlements: "id" };

export async function loadAll(sb: SupabaseClient, meId: string): Promise<DB> {
  const db: any = { currentAdminId: meId };
  const keyOf: Record<string, string> = { admins: "admins", players: "players", payment_accounts: "accounts", payments: "payments", merchant_transactions: "merchant", rake_records: "rake", credits: "credits", rakeback_calculations: "calcs", settlements: "settlements", ledger_entries: "ledger", support_tickets: "tickets", audit_logs: "audit" };
  // Everything is requested at once: the panel opens after one round trip, not five in a row.
  const [rows, logs, st] = await Promise.all([
    Promise.all(SPECS.map((sp) => fetchAll(sb, sp.table, ORDER[sp.table] ?? "created_at", MAX[sp.table]).catch(async () => fetchAll(sb, sp.table, "id", MAX[sp.table])))),
    fetchAll(sb, "payment_verification_logs", "timestamp", 5000),
    sb.from("app_settings").select("*").eq("id", 1).maybeSingle().then((r) => r.data),
  ]);
  SPECS.forEach((sp, i) => { db[keyOf[sp.table]] = rows[i].map(sp.from); });
  db.payments = db.payments.filter((x: any) => !String(x.proofUrl ?? "").includes("/fwd-")); // forwarded chat screenshots are not payments
  const payById = new Map<string, any>(db.payments.map((x: any) => [x.id, x]));
  for (const l of logs) payById.get(l.payment_id)?.log.push({ action: l.action, adminId: l.admin_id, reason: s(l.reason), ts: l.timestamp }); // verification logs belong to their payment
  db.settings = { defaultRakeback: n(st?.default_rakeback ?? 30), timeToleranceMin: n(st?.time_tolerance_min ?? 10) };
  return db as DB;
}

/** Fast path for live updates: just the payments (with their verification logs), the same way loadAll builds them. */
export async function loadPayments(sb: SupabaseClient): Promise<DB["payments"]> {
  const sp = SPECS.find((x) => x.table === "payments")!;
  const [rows, logs] = await Promise.all([fetchAll(sb, "payments", "created_at"), fetchAll(sb, "payment_verification_logs", "timestamp", 5000)]);
  const pays = rows.map(sp.from).filter((x: any) => !String(x.proofUrl ?? "").includes("/fwd-")) as DB["payments"];
  const byId = new Map(pays.map((x) => [x.id, x]));
  for (const l of logs) byId.get(l.payment_id)?.log.push({ action: l.action, adminId: l.admin_id, reason: s(l.reason), ts: l.timestamp });
  return pays;
}

/** Write only what changed between two snapshots. Append-only tables only ever receive inserts. */
/** Tables are written in waves: a table only waits for the tables it points at, and each wave runs in parallel. */
const WAVES = [
  ["admins", "players", "payment_accounts"],
  // Bank records before payments: accepting a payment to our account needs its bank record saved first (database rule).
  ["merchant_transactions"],
  ["payments", "rake_records", "credits", "rakeback_calculations", "support_tickets", "ledger_entries", "audit_logs"],
  ["settlements"],
];
export async function syncChanges(sb: SupabaseClient, prev: DB, next: DB) {
  for (const wave of WAVES) {
    await Promise.all(SPECS.filter((sp) => wave.includes(sp.table)).map(async (sp) => {
      const before = new Map(sp.list(prev).map((x) => [x.id, JSON.stringify(x)]));
      const changed = sp.list(next).filter((x) => before.get(x.id) !== JSON.stringify(x));
      const fresh = sp.appendOnly ? changed.filter((x) => !before.has(x.id)) : changed;
      if (!fresh.length) return;
      // Append-only tables get a plain INSERT: any ON CONFLICT form needs read permission (tested), and employees may
      // write audit entries they are not allowed to read. A duplicate (23505) only means a retry already saved it.
      const rows = fresh.map((x) => sp.to(x, next));
      const { error } = sp.appendOnly ? await sb.from(sp.table).insert(rows) : await sb.from(sp.table).upsert(rows, { onConflict: "id" });
      if (error && !(sp.appendOnly && error.code === "23505")) throw new Error(`${sp.table}: ${error.message}`);
    }));
  }
  // verification log entries
  const seen = new Set(prev.payments.flatMap((p) => p.log.map((l) => p.id + "|" + l.ts)));
  const logRows = next.payments.flatMap((p) => p.log.filter((l) => !seen.has(p.id + "|" + l.ts)).map((l) => ({ payment_id: p.id, admin_id: l.adminId, action: l.action, reason: l.reason || null, timestamp: l.ts })));
  if (logRows.length) {
    const { error } = await sb.from("payment_verification_logs").insert(logRows);
    if (error) throw new Error("payment_verification_logs: " + error.message);
  }
  if (JSON.stringify(prev.settings) !== JSON.stringify(next.settings)) {
    // Upsert, not update: if the single settings row is missing, an update silently changes nothing and the value
    // snaps back to the default on refresh. `.select()` makes a save blocked by permissions fail loudly too.
    const { data, error } = await sb.from("app_settings").upsert({ id: 1, default_rakeback: next.settings.defaultRakeback, time_tolerance_min: next.settings.timeToleranceMin }, { onConflict: "id" }).select("id");
    if (error) throw new Error("app_settings: " + error.message);
    if (!data?.length) throw new Error("app_settings: settings were not saved (no permission).");
  }
}
