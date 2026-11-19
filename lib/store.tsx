"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { DB, Calc, Payment, Player, PlayerGroup, LedgerType, Role, Ticket, Permission } from "./types";
import { seed, emptyDB } from "./seed";
import { supabase } from "./supabase";
import { loadAll, loadPayments, syncChanges } from "./remote";
import { can, checkPayment } from "./logic";
import { addDays, inr } from "./format";
import { figures, isLocked, refreshCalc, weekPlayerIds } from "./calc";

const KEY = "ops-panel-v1";
type Res = { ok: true } | { ok: false; error: string };
const ok: Res = { ok: true };
const fail = (error: string): Res => ({ ok: false, error });
const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random()).slice(2));
const nowIso = () => new Date().toISOString();

type Auth = "loading" | "out" | "noadmin" | "pending" | "rejected" | "ready";
export interface SignupProfile { name: string; instagram: string; phone: string; clubggId: string }
interface Ctx {
  live: boolean; auth: Auth; myPlayerId: string | null; pendingSignups: number; rejectReason: string;
  requestAccess: (p: SignupProfile) => Promise<string | null>; signInWithGoogle: () => Promise<string | null>; signOut: () => Promise<void>; refresh: () => Promise<void>;
  /** Quick live update: re-fetch only payments (used when a payment arrives, so Payments/Verification update in well under a second). */
  refreshPayments: () => Promise<void>;
  db: DB; ready: boolean; me: { id: string; name: string; email: string; role: Role; status: "active" | "disabled"; createdAt: string; chatName?: string | null }; role: Role;
  allowed: (p: Permission) => boolean;
  toast: string; notify: (m: string) => void;
  resetDemo: () => void; setAdmin: (id: string) => void;
  addPlayer: (p: Omit<Player, "id" | "createdAt">) => Res;
  updatePlayer: (id: string, patch: Partial<Player>, reason: string) => Res;
  addPayment: (x: { playerId: string; accountId: string; amount: number; utr: string; paymentTs: string; proofUrl: string | null }) => Res;
  fillPaymentDetails: (id: string, x: { accountId: string; amount: number; utr: string; paymentTs: string; paidTo?: string }) => Res;
  /** Accept a payment (optionally saving the screenshot details first) in one save, so the two can't race. */
  acceptPayment: (id: string, x?: { accountId: string; amount: number; utr: string; paymentTs: string; paidTo?: string }) => Res;
  decidePayment: (id: string, action: "verify" | "reject" | "review" | "flag_proof", reason: string) => Res;
  addMerchantTxn: (x: { accountId: string; utr: string; amount: number; ts: string }) => Res;
  /** Statement upload: add the bank rows, then verify every waiting payment that now matches exactly. */
  importStatement: (rows: { accountId: string; utr: string; amount: number; ts: string }[]) => Res & { added?: number; skipped?: number; verified?: string[]; confirmed?: string[]; missing?: string[] };
  setRake: (playerId: string, weekStart: string, rake: number) => Res;
  addCredit: (x: { playerId: string; holderName?: string; group?: PlayerGroup; amount: number; date: string; reason: string; notes: string }) => Res;
  /**
   * Admin correction from the Credit list: set a person's correct credit total. The difference is taken from (or added to)
   * their newest open credits; credits in approved/settled weeks are never touched. Logged with old → new and the note.
   */
  adjustPersonCredit: (x: { playerId: string; holderName?: string; group: PlayerGroup; shown: number; upToDay: string; newTotal: number; note: string }) => Res;
  calculateWeek: (weekStart: string, playerId?: string) => Res;
  advanceCalc: (id: string, to: "under_review" | "approved" | "settled") => Res;
  advanceWeek: (weekStart: string, to: "under_review" | "approved" | "settled") => Res;
  addTicket: (x: { playerId: string; subject: string; description: string; category: string }) => Res;
  updateTicket: (id: string, patch: Partial<Ticket>) => Res;
  addAdmin: (x: { name: string; email: string; role: "admin" | "employee" }) => Res;
  updateAdmin: (id: string, patch: Partial<DB["admins"][number]>) => Res;
  addAccount: (name: string, identifier: string) => Res;
  setSettings: (s: Partial<DB["settings"]>) => Res;
}
const C = createContext<Ctx | null>(null);
export const useStore = () => { const c = useContext(C); if (!c) throw new Error("no store"); return c; };

export function StoreProvider({ children }: { children: ReactNode }) {
  const live = !!supabase;
  const [db, setDb] = useState<DB>(() => (live ? emptyDB() : seed()));
  const [ready, setReady] = useState(false);
  const [auth, setAuth] = useState<Auth>(live ? "loading" : "ready");
  const [myPlayerId, setMyPlayerId] = useState<string | null>(null);
  const [pendingSignups, setPendingSignups] = useState(0);
  const [rejectReason, setRejectReason] = useState("");
  const [toast, setToast] = useState("");

  // A background refresh must never overwrite a change the user just made: skip it if a save is in flight or anything changed meanwhile.
  const writes = useRef<Promise<unknown>[]>([]);
  const dbRef = useRef(db);
  dbRef.current = db;
  const ver = useRef(0);
  const hydrate = useCallback(async () => {
    if (!supabase) return;
    const v = ver.current;
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      // Just back from Google: the session is still being read from the URL. Wait for SIGNED_IN instead of flashing the login page.
      if (typeof window !== "undefined" && /access_token=|[?&]code=/.test(window.location.hash + window.location.search)) return;
      setAuth("out"); setReady(true); return;
    }
    // Start the heavy load now, alongside the role lookup, instead of after it.
    const loading = loadAll(supabase, "").then((d) => ({ d, e: null as Error | null }), (e: Error) => ({ d: null, e }));
    const { data: me } = await supabase.from("admins").select("id,status").eq("auth_user_id", session.user.id).maybeSingle();
    let meId = "";
    if (me && me.status === "active") { meId = me.id; setMyPlayerId(null); }
    else {
      const { data: pl } = await supabase.from("players").select("id").eq("auth_user_id", session.user.id).eq("status", "active").maybeSingle();
      if (!pl) {
        // Not staff and not an approved player: show the request status, filing it first if this is a fresh sign-up.
        let { data: sg } = await supabase.from("player_signups").select("status,reject_reason").eq("auth_user_id", session.user.id).maybeSingle();
        const { data: { user } } = await supabase.auth.getUser();
        const md = user?.user_metadata ?? session.user.user_metadata ?? {};
        if (!sg && md.signup_name && md.signup_instagram) {
          const ins = await supabase.from("player_signups").insert({
            auth_user_id: session.user.id, email: session.user.email, name: md.signup_name,
            instagram_username: String(md.signup_instagram).replace(/^@/, ""), phone: md.signup_phone || null, clubgg_id: md.signup_clubgg || null,
          });
          if (!ins.error) sg = { status: "pending", reject_reason: null };
          else setToast("Could not file your request: " + ins.error.message);
        }
        setRejectReason(sg?.reject_reason ?? "");
        setAuth(sg?.status === "pending" ? "pending" : sg?.status === "rejected" ? "rejected" : "noadmin");
        setReady(true); return;
      }
      setMyPlayerId(pl.id);
    }
    const countP = meId ? supabase.from("player_signups").select("id", { count: "exact", head: true }).eq("status", "pending") : null;
    const [res, cnt] = await Promise.all([loading, countP]);
    if (cnt) setPendingSignups(cnt.count ?? 0);
    if (res.e || !res.d) { setToast("Could not load data: " + (res.e?.message ?? "unknown error")); setAuth("out"); }
    else { res.d.currentAdminId = meId; if (ver.current === v && writes.current.length === 0) setDb(res.d); setAuth("ready"); }
    setReady(true);
  }, []);
  const refreshPayments = useCallback(async () => {
    if (!supabase) return;
    const v = ver.current;
    try {
      const pays = await loadPayments(supabase);
      // Same safety rule as the full refresh: never overwrite a change the user is saving right now.
      if (ver.current === v && writes.current.length === 0) setDb((d) => ({ ...d, payments: pays }));
    } catch { /* the full refresh that follows catches up */ }
  }, []);
  useEffect(() => {
    if (live && supabase) {
      hydrate();
      const { data: sub } = supabase.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_IN" || ev === "SIGNED_OUT") hydrate(); });
      return () => sub.subscription.unsubscribe();
    }
    try { const raw = localStorage.getItem(KEY); if (raw) setDb(JSON.parse(raw)); } catch {}
    setReady(true);
  }, [live, hydrate]);
  useEffect(() => { if (ready && !live) try { localStorage.setItem(KEY, JSON.stringify(db)); } catch {} }, [db, ready, live]);

  const notify = useCallback((m: string) => { setToast(m); setTimeout(() => setToast(""), 3000); }, []);
  const me: { id: string; name: string; email: string; role: Role; status: "active" | "disabled"; createdAt: string } = myPlayerId
    ? { id: "", name: db.players.find((p) => p.id === myPlayerId)?.name ?? "Player", email: "", role: "player", status: "active", createdAt: "" }
    : db.admins.find((a) => a.id === db.currentAdminId) ?? db.admins[0] ?? { id: "", name: "", email: "", role: "player" as Role, status: "disabled" as const, createdAt: "" };
  const allowed = useCallback((p: Permission) => me.status === "active" && can(me.role, p), [me.role, me.status]);

  /** Run a mutation on a deep copy so a failed rule never leaves partial state. */
  const mutate = useCallback((perm: Permission | null, fn: (n: DB) => string | void): Res => {
    if (perm && !allowed(perm)) return fail(`Your role (${me.role.replace(/_/g, " ")}) cannot do this.`);
    const base = dbRef.current;
    const n: DB = structuredClone(base);
    const err = fn(n);
    if (err) return fail(err);
    ver.current++;
    dbRef.current = n;
    setDb(n);
    if (supabase) {
      const job: Promise<unknown> = syncChanges(supabase, base, n)
        .catch(async (e: Error) => {
          setToast("Save failed, reverted: " + e.message);
          setTimeout(() => setToast(""), 6000);
          writes.current = writes.current.filter((x) => x !== job);
          ver.current++;
          await hydrate();
        })
        .finally(() => { writes.current = writes.current.filter((x) => x !== job); });
      writes.current.push(job);
    }
    return ok;
  }, [allowed, me.role, hydrate]);

  const A = (n: DB, entity: string, entityId: string, action: string, oldValue: string, newValue: string, reason = "") =>
    n.audit.unshift({ id: uid(), actor: n.currentAdminId, entity, entityId, action, oldValue, newValue, reason, at: nowIso() });
  const staleReason = (n: DB, c: Calc) => {
    if (isLocked(c)) return "";
    const f = figures(n, c.playerId, c.weekStart);
    return f.rake === c.rake && f.pct === c.pct && f.gross === c.gross && f.credits === c.credits && f.net === c.net ? ""
      : "Out of date: the rake, credits or rate changed since this was calculated. Press Calculate to refresh, then continue.";
  };
  /** The final, approved figures are posted to the ledger exactly once. */
  const postApproval = (n: DB, c: Calc) => {
    L(n, c.playerId, "rake", c.rake, c.id, `Rake for week of ${c.weekStart}`);
    L(n, c.playerId, "gross_rakeback", c.gross, c.id, `Gross rakeback ${inr(c.rake)} × ${c.pct}%`);
  };
  const L = (n: DB, playerId: string | null, type: LedgerType, amount: number, ref: string, description: string) =>
    n.ledger.unshift({ id: uid(), playerId, type, amount, ref, description, by: n.currentAdminId, at: nowIso() });


  const value: Ctx = {
    live, auth, myPlayerId, pendingSignups, rejectReason, refresh: hydrate,
    refreshPayments,
    // First-time Google users (no admin/player/request yet) file their request from the signed-in session.
    requestAccess: async (p) => {
      const { data: { user } } = await supabase!.auth.getUser();
      if (!user) return "Not signed in.";
      if (!p.instagram.trim()) return "Instagram username is required.";
      if (!p.clubggId.trim()) return "ClubGG Name is required.";
      const ins = await supabase!.from("player_signups").insert({ auth_user_id: user.id, email: user.email, name: p.name, instagram_username: p.instagram, phone: p.phone || null, clubgg_id: p.clubggId || null });
      if (ins.error && ins.error.code !== "23505") return "Could not file your request: " + ins.error.message;
      await hydrate(); return null;
    },
    signInWithGoogle: async () => { const { error } = await supabase!.auth.signInWithOAuth({ provider: "google", options: { redirectTo: window.location.origin } }); return error ? error.message : null; },
    signOut: async () => { await supabase?.auth.signOut(); setDb(emptyDB()); setMyPlayerId(null); setAuth("out"); },
    // Demo copy only: viewing as a player shows just that player's rows, like row-level security does on the live site.
    db: !live && myPlayerId ? { ...db, players: db.players.filter((p) => p.id === myPlayerId), payments: db.payments.filter((x) => x.playerId === myPlayerId), credits: db.credits.filter((x) => x.playerId === myPlayerId), rake: db.rake.filter((x) => x.playerId === myPlayerId), calcs: db.calcs.filter((x) => x.playerId === myPlayerId), settlements: db.settlements.filter((x) => x.playerId === myPlayerId), ledger: db.ledger.filter((x) => x.playerId === myPlayerId), tickets: db.tickets.filter((x) => x.playerId === myPlayerId), merchant: [], audit: [], admins: [] } : db,
    ready, me, role: me.role, allowed, toast, notify,

    resetDemo: () => { if (live) return; setDb(seed()); notify("Demo data reset"); },
    setAdmin: (id) => { if (live) return; if (id.startsWith("player:")) { setMyPlayerId(id.slice(7)); return; } setMyPlayerId(null); if (id) setDb((d) => ({ ...d, currentAdminId: id })); },
    addPlayer: (p) => mutate("manage_players", (n) => {
      if (!p.name.trim() || !p.instagram.trim() || !p.clubggId.trim()) return "Name, Instagram username and ClubGG Name are required.";
      // "NA", "N/A", "none", "-"… are not real values (same list as the sign-up form).
      const na = /^(n\/?a|n\.?a\.?|none|nil|null|no|nothing|not ?available|-+|\.+|x+|0+)$/i;
      if (na.test(p.instagram.trim().replace(/^@/, "")) || na.test(p.clubggId.trim()) || (p.phone.trim() && na.test(p.phone.trim()))) return "Enter real details: NA, N/A, none or - are not allowed for Instagram, ClubGG Name or phone.";
      if (me.role === "admin" && (p.rakebackPct < 0 || p.rakebackPct > 100)) return "Rakeback % must be between 0 and 100.";
      if (n.players.some((x) => x.code.toLowerCase() === p.code.toLowerCase())) return "Player ID already exists.";
      if (p.clubggId && n.players.some((x) => x.clubggId === p.clubggId)) return "ClubGG Name already belongs to another player.";
      const pl = { ...p, rakebackPct: me.role === "admin" ? p.rakebackPct : n.settings.defaultRakeback, id: uid(), createdAt: nowIso() };
      n.players.unshift(pl);
      A(n, "player", pl.id, "created", "", `${pl.name} @ ${pl.rakebackPct}%`);
    }),
    updatePlayer: (id, patch, reason) => mutate("manage_players", (n) => {
      const pl = n.players.find((x) => x.id === id); if (!pl) return "Player not found.";
      if (patch.rakebackPct !== undefined) {
        if (patch.rakebackPct < 0 || patch.rakebackPct > 100) return "Rakeback % must be between 0 and 100.";
        if (patch.rakebackPct !== pl.rakebackPct) {
          if (me.role !== "admin") return "Only an admin can change a rakeback percentage.";
          if (!reason.trim()) return "A reason is required to change rakeback %.";
          A(n, "player.rakeback_pct", id, "changed", pl.rakebackPct + "%", patch.rakebackPct + "%", reason);
        }
      }
      // Contact details: record what changed (old → new) in the audit log.
      const F: [keyof Player, string][] = [["name", "name"], ["instagram", "instagram"], ["phone", "phone"], ["clubggId", "ClubGG Name"], ["payoutUpi", "payout UPI"], ["notes", "notes"]];
      const diff = F.filter(([k]) => k in patch && String(patch[k] ?? "") !== String(pl[k] ?? ""));
      if (diff.length) A(n, "player.details", id, "edited", diff.map(([k, l]) => `${l}: ${pl[k] || "—"}`).join("; "), diff.map(([k, l]) => `${l}: ${patch[k] || "—"}`).join("; "), reason);
      Object.assign(pl, patch);
      n.calcs.filter((c) => c.playerId === id).forEach((c) => refreshCalc(n, c)); // unapproved weeks follow the new rate
    }),

    addPayment: (x) => mutate("create_payment", (n) => {
      if (!(x.amount > 0)) return "Amount must be greater than 0.";
      if (!/^[A-Za-z0-9]{6,40}$/.test(x.utr.trim())) return "UTR must be 6-40 letters/numbers.";
      const pay: Payment = {
        id: uid(), code: `PAY-${uid().slice(0, 6).toUpperCase()}`, playerId: x.playerId, accountId: x.accountId, amount: x.amount, utr: x.utr.trim(),
        paymentTs: x.paymentTs, proofUrl: x.proofUrl, proofSuspect: false, status: "pending", verifiedBy: null, verifiedAt: null,
        rejectionReason: "", createdAt: nowIso(), log: [],
      };
      n.payments.unshift(pay);
      const c = checkPayment(n, pay);
      if (c.flags.includes("Duplicate UTR") || c.flags.includes("Already used transaction")) pay.status = "duplicate";
      else if (c.flags.some((f) => ["Amount mismatch", "UTR mismatch", "Time mismatch", "Account mismatch"].includes(f))) pay.status = "mismatch";
      A(n, "payment", pay.id, "submitted", "", `${inr(pay.amount)} · ${pay.status}`);
    }),
    // Staff read the amount/UTR/time off a chat screenshot, then the usual merchant-record check runs.
    fillPaymentDetails: (id, x) => mutate("verify_payment", (n) => {
      const p = n.payments.find((y) => y.id === id); if (!p) return "Payment not found.";
      if (!["pending", "under_review", "mismatch", "duplicate"].includes(p.status)) return "This payment is already decided.";
      if (!(x.amount > 0)) return "Amount must be greater than 0.";
      if (!/^[A-Za-z0-9]{6,40}$/.test(x.utr.trim())) return "UTR must be 6-40 letters/numbers.";
      if (!x.accountId) return "Choose the payment account.";
      Object.assign(p, { amount: x.amount, utr: x.utr.trim(), accountId: x.accountId, paymentTs: x.paymentTs, paidTo: x.paidTo ?? p.paidTo ?? null, status: "pending" as const });
      const c = checkPayment(n, p);
      if (c.flags.includes("Duplicate UTR") || c.flags.includes("Already used transaction")) p.status = "duplicate";
      else if (c.flags.some((f) => ["Amount mismatch", "UTR mismatch", "Time mismatch", "Account mismatch"].includes(f))) p.status = "mismatch";
      A(n, "payment", id, "details entered", "", `${inr(p.amount)} · ${p.status}`);
    }),
    acceptPayment: (id, x) => mutate("verify_payment", (n) => {
      const p = n.payments.find((y) => y.id === id); if (!p) return "Payment not found.";
      if (p.status === "verified") return "This payment is already accepted.";
      if (p.status === "rejected") return "This payment is already rejected.";
      if (x) {
        if (!(x.amount > 0)) return "Amount must be greater than 0.";
        if (!/^[A-Za-z0-9]{6,40}$/.test(x.utr.trim())) return "UTR must be 6-40 letters/numbers.";
        if (!x.accountId && !x.paidTo) return "Choose the payment account."; // no account = player to player
        Object.assign(p, { amount: x.amount, utr: x.utr.trim(), accountId: x.accountId, paymentTs: x.paymentTs, paidTo: x.paidTo ?? p.paidTo ?? null });
      }
      const c = checkPayment(n, p);
      if (c.flags.includes("Details needed")) return "Enter the amount and UTR first.";
      if (c.flags.includes("Duplicate UTR") || c.flags.includes("Already used transaction")) return "This UTR is already used by another payment. Reject it, or check the UTR.";
      // Paid to our bank: only when the bank records show this exact money. Player to player (no account): the team confirms.
      const exact = c.txn && !c.flags.some((f) => ["Amount mismatch", "Account mismatch", "Time mismatch"].includes(f));
      if (p.accountId && !exact) return "Not in the bank records yet. You can accept it once the day's statement shows this money.";
      const prev = p.status;
      p.status = "verified"; p.verifiedBy = n.currentAdminId; p.verifiedAt = nowIso();
      if (exact) c.txn!.usedBy = p.id;
      L(n, p.playerId, "deposit", p.amount, p.code, `Verified deposit · UTR ${p.utr}`);
      p.log.unshift({ action: "accepted", adminId: n.currentAdminId, reason: "", ts: nowIso() });
      A(n, "payment", id, "accepted", prev, `${inr(p.amount)} · UTR ${p.utr}`);
    }),
    decidePayment: (id, action, reason) => mutate("verify_payment", (n) => {
      const p = n.payments.find((x) => x.id === id); if (!p) return "Payment not found.";
      const prev = p.status;
      if (action === "flag_proof") {
        p.proofSuspect = !p.proofSuspect;
        A(n, "payment", id, p.proofSuspect ? "proof flagged" : "proof flag cleared", "", "", reason);
        return;
      }
      if (p.status === "verified") return "This payment is already verified and cannot be verified again.";
      if (p.status === "rejected" && action !== "review") return "This payment is already rejected.";
      if (action === "verify") {
        // Accept from the checked screenshot. The day's statement upload confirms it later (or flags it as not found).
        const c = checkPayment(n, p);
        if (c.flags.includes("Details needed")) return "Enter the amount and UTR first.";
        if (c.flags.includes("Duplicate UTR") || c.flags.includes("Already used transaction")) return "This UTR is already used by another payment. Reject it, or check the UTR.";
        p.status = "verified"; p.verifiedBy = n.currentAdminId; p.verifiedAt = nowIso();
        // If a bank record already matches exactly, link it now (confirmed straight away).
        if (c.txn && !c.flags.some((f) => ["Amount mismatch", "Account mismatch", "Time mismatch"].includes(f))) c.txn.usedBy = p.id;
        L(n, p.playerId, "deposit", p.amount, p.code, `Verified deposit · UTR ${p.utr}`);
      } else if (action === "reject") {
        if (!reason.trim()) return "A rejection reason is required.";
        p.status = "rejected"; p.rejectionReason = reason;
      } else {
        p.status = "under_review";
      }
      p.log.unshift({ action: action === "verify" ? "verified" : action === "reject" ? "rejected" : "marked for review", adminId: n.currentAdminId, reason, ts: nowIso() });
      A(n, "payment", id, action, prev, p.status, reason);
    }),
    importStatement: (rows) => {
      let added = 0, skipped = 0; const verified: string[] = []; const confirmed: string[] = []; const missing: string[] = [];
      const r = mutate("merchant_records", (n) => {
        for (const x of rows) {
          if (!(x.amount > 0) || !x.utr.trim() || n.merchant.some((t) => t.utr.toUpperCase() === x.utr.trim().toUpperCase())) { skipped++; continue; }
          n.merchant.unshift({ id: uid(), accountId: x.accountId, utr: x.utr.trim(), amount: x.amount, ts: x.ts, usedBy: null }); added++;
        }
        if (added) A(n, "merchant_txn", "statement", "imported", "", `${added} bank rows`);
        // Auto-verify only exact matches: same UTR, amount, account and time, nothing flagged.
        if (allowed("verify_payment")) for (const p of n.payments.filter((y) => ["pending", "under_review", "mismatch"].includes(y.status))) {
          const c = checkPayment(n, p);
          if (!c.txn || c.flags.length) continue;
          const prev = p.status;
          p.status = "verified"; p.verifiedBy = n.currentAdminId; p.verifiedAt = nowIso(); c.txn.usedBy = p.id;
          L(n, p.playerId, "deposit", p.amount, p.code, `Verified deposit · UTR ${p.utr}`);
          p.log.unshift({ action: "verified (statement match)", adminId: n.currentAdminId, reason: "", ts: nowIso() });
          A(n, "payment", p.id, "verify", prev, p.status, "Matched on uploaded statement");
          verified.push(p.code);
        }
        // Payments the team already accepted: confirm the ones found in the statement (same UTR, amount and account).
        const used = new Set(n.merchant.map((t) => t.usedBy).filter(Boolean));
        const latest: Record<string, string> = {}; // per account: a statement only speaks for its own account
        for (const x of rows) if (!latest[x.accountId] || x.ts > latest[x.accountId]) latest[x.accountId] = x.ts;
        for (const p of n.payments.filter((y) => y.status === "verified" && !used.has(y.id))) {
          const t = n.merchant.find((m) => !m.usedBy && m.utr.toUpperCase() === p.utr.trim().toUpperCase());
          if (t && Math.round(t.amount * 100) === Math.round(p.amount * 100) && t.accountId === p.accountId) {
            t.usedBy = p.id; confirmed.push(p.code);
            p.log.unshift({ action: "confirmed in bank statement", adminId: n.currentAdminId, reason: "", ts: nowIso() });
          } else if (latest[p.accountId] && p.paymentTs <= latest[p.accountId]) missing.push(p.code); // the statement covers this time but the money isn't in it
        }
      });
      return { ...r, added, skipped, verified, confirmed, missing };
    },
    addMerchantTxn: (x) => mutate("merchant_records", (n) => {
      if (!(x.amount > 0)) return "Amount must be greater than 0.";
      if (n.merchant.some((t) => t.utr.toUpperCase() === x.utr.trim().toUpperCase())) return "This reference is already recorded.";
      n.merchant.unshift({ id: uid(), accountId: x.accountId, utr: x.utr.trim(), amount: x.amount, ts: x.ts, usedBy: null });
      A(n, "merchant_txn", x.utr, "recorded", "", inr(x.amount));
    }),

    setRake: (playerId, weekStart, rake) => mutate("rake", (n) => {
      if (!(rake >= 0)) return "Rake must be 0 or more.";
      const locked = n.calcs.find((c) => c.playerId === playerId && c.weekStart === weekStart && ["approved", "settled"].includes(c.status));
      if (locked) return "This week is already approved. Record an adjustment instead of editing rake.";
      const ex = n.rake.find((r) => r.playerId === playerId && r.weekStart === weekStart);
      if (ex) { A(n, "rake", ex.id, "updated", inr(ex.rake), inr(rake)); ex.rake = rake; }
      else { n.rake.push({ id: uid(), playerId, weekStart, weekEnd: addDays(weekStart, 6), rake }); A(n, "rake", playerId, "created", "", inr(rake)); }
      const c0 = n.calcs.find((c) => c.playerId === playerId && c.weekStart === weekStart);
      if (c0) refreshCalc(n, c0);
    }),
    adjustPersonCredit: (x) => mutate("credits", (n) => {
      // Admins and employees (the credits permission). The reason is mandatory and every change is audited.
      const target = Math.round(x.newTotal * 100) / 100;
      if (!(target >= 0)) return "Enter the correct credit amount (0 or more).";
      let diff = Math.round((target - x.shown) * 100) / 100;
      if (diff === 0) return "That is the same amount.";
      if (!x.note.trim()) return "Add a note explaining the difference.";
      const holder = (x.holderName ?? "").trim().toLowerCase();
      const locked = (c: { playerId: string; date: string }) => !!c.playerId && n.calcs.some((k) => k.playerId === c.playerId && c.date >= k.weekStart && c.date <= k.weekEnd && ["approved", "settled"].includes(k.status));
      // This person's open credits in this group, newest first.
      const open = n.credits.filter((c) => c.status === "approved" && c.date <= x.upToDay && (c.group ?? "daily") === x.group
        && (x.playerId ? c.playerId === x.playerId : !c.playerId && (c.holderName ?? "").trim().toLowerCase() === holder) && !locked(c))
        .sort((p, q) => q.date.localeCompare(p.date) || q.createdAt.localeCompare(p.createdAt));
      if (!open.length) return "There are no open credits to adjust (the rest is in an approved week). Issue a new credit instead.";
      if (diff < 0 && -diff > Math.round(open.reduce((t, c) => t + c.amount, 0) * 100) / 100) return "Part of this total is in an approved week and can't be changed here.";
      const tag = `Credit total corrected ${inr(x.shown)} → ${inr(target)} · ${x.note.trim()}`;
      const touched = new Set<string>();
      const change = (c: (typeof open)[number], amt: number) => {
        const d = Math.round((amt - c.amount) * 100) / 100;
        L(n, c.playerId || null, "adjustment", d, c.id, (c.playerId ? "" : `${c.holderName}: `) + tag);
        A(n, "credit", c.id, amt > 0 ? "adjusted" : "cancelled", inr(c.amount), inr(amt), x.note.trim());
        c.notes = [c.notes, `Adjusted ${d > 0 ? "+" : "−"}${inr(Math.abs(d))}: ${x.note.trim()}`].filter(Boolean).join(" · ");
        if (amt > 0) c.amount = amt; else c.status = "rejected"; // a credit corrected down to 0 is cancelled, not deleted
        if (c.playerId) touched.add(c.playerId);
      };
      if (diff > 0) change(open[0], Math.round((open[0].amount + diff) * 100) / 100);
      else for (const c of open) {
        if (diff === 0) break;
        const take = Math.min(c.amount, -diff);
        change(c, Math.round((c.amount - take) * 100) / 100);
        diff = Math.round((diff + take) * 100) / 100;
      }
      n.calcs.filter((k) => touched.has(k.playerId)).forEach((k) => refreshCalc(n, k));
    }),
    addCredit: (x) => mutate("credits", (n) => {
      if (!(x.amount > 0)) return "Credit must be greater than 0.";
      if (!x.reason.trim()) return "A reason is required.";
      const holder = (x.holderName ?? "").trim();
      if (!x.playerId && !holder) return "Choose a player or type a name.";
      if (holder.length > 60) return "Name must be 60 characters or fewer.";
      const wk = x.playerId && n.calcs.find((c) => c.playerId === x.playerId && x.date >= c.weekStart && x.date <= c.weekEnd && ["approved", "settled"].includes(c.status));
      if (wk) return "That week's settlement is already approved. Record an adjustment instead.";
      const cr = { id: uid(), playerId: x.playerId, ...(x.playerId ? {} : { holderName: holder }), group: x.group ?? "daily", amount: x.amount, date: x.date, reason: x.reason, status: "approved" as const, approvedBy: n.currentAdminId, notes: x.notes, createdAt: nowIso() };
      n.credits.unshift(cr);
      // Gross rakeback is untouched: the credit is a separate record that reduces only the Monday payable.
      L(n, x.playerId || null, "credit", x.amount, cr.id, x.playerId ? x.reason : `${holder}: ${x.reason}`);
      A(n, "credit", cr.id, "issued", "", inr(x.amount) + (x.playerId ? "" : " to " + holder), x.reason);
      if (x.playerId) n.calcs.filter((c) => c.playerId === x.playerId && x.date >= c.weekStart && x.date <= c.weekEnd).forEach((c) => refreshCalc(n, c));
    }),

    calculateWeek: (weekStart, playerId) => mutate("rake", (n) => {
      let made = 0;
      for (const pid of weekPlayerIds(n, weekStart).filter((id) => !playerId || id === playerId)) {
        const ex = n.calcs.find((c) => c.playerId === pid && c.weekStart === weekStart);
        if (isLocked(ex)) continue; // approved history is never overwritten
        if (ex) {
          const before = ex.net;
          refreshCalc(n, ex); ex.calculatedAt = nowIso();
          if (before !== ex.net) A(n, "calculation", ex.id, "recalculated", inr(before), inr(ex.net), "Recalculated before approval");
        } else {
          const c: Calc = { id: uid(), playerId: pid, weekStart, weekEnd: addDays(weekStart, 6), status: "pending", calculatedAt: nowIso(), ...figures(n, pid, weekStart) };
          n.calcs.push(c);
          A(n, "calculation", c.id, "created", "", inr(c.net));
        }
        made++;
      }
      if (!made) return playerId ? "Nothing to calculate: add this player's rake (or a credit) for the week first, or it is already approved." : "No rake or credits to calculate for this week.";
    }),
    advanceCalc: (id, to) => mutate(to === "under_review" ? "rake" : "settlement", (n) => {
      const c = n.calcs.find((x) => x.id === id); if (!c) return "Calculation not found.";
      const order = { pending: 0, under_review: 1, approved: 2, settled: 3 } as const;
      if (order[to] !== order[c.status] + 1) return `Cannot move from ${c.status.replace("_", " ")} to ${to.replace("_", " ")}.`;
      if (to === "settled" && n.settlements.some((s) => s.calcId === id && s.settledAt)) return "Already settled.";
      const stale = staleReason(n, c); if (stale && to !== "settled") return stale;
      const prev = c.status; c.status = to;
      if (to === "approved") { postApproval(n, c); n.settlements.push({ id: uid(), playerId: c.playerId, calcId: id, amount: c.net, approvedBy: n.currentAdminId, settledAt: null }); }
      if (to === "settled") {
        const s = n.settlements.find((x) => x.calcId === id)!; s.settledAt = nowIso();
        L(n, c.playerId, "settlement", c.net, id, `Settlement: ${inr(c.gross)} gross − ${inr(c.credits)} credits`);
      }
      A(n, "calculation", id, to, prev, to);
    }),
    advanceWeek: (weekStart, to) => mutate(to === "under_review" ? "rake" : "settlement", (n) => {
      const from = { under_review: "pending", approved: "under_review", settled: "approved" }[to] as Calc["status"];
      const rows = n.calcs.filter((c) => c.weekStart === weekStart && c.status === from);
      if (!rows.length) return `Nothing in "${from.replace("_", " ")}" to move forward.`;
      if (to !== "settled") { const bad = rows.map((c) => staleReason(n, c)).find(Boolean); if (bad) return bad; }
      for (const c of rows) {
        c.status = to;
        if (to === "approved") postApproval(n, c);
        if (to === "approved") n.settlements.push({ id: uid(), playerId: c.playerId, calcId: c.id, amount: c.net, approvedBy: n.currentAdminId, settledAt: null });
        if (to === "settled") {
          const s = n.settlements.find((x) => x.calcId === c.id); if (s) s.settledAt = nowIso();
          L(n, c.playerId, "settlement", c.net, c.id, `Settlement: ${inr(c.gross)} gross − ${inr(c.credits)} credits`);
        }
        A(n, "calculation", c.id, to, from, to);
      }
    }),
    addTicket: (x) => mutate("support", (n) => {
      if (!x.subject.trim()) return "Subject is required.";
      const t: Ticket = { id: uid(), code: `T-${10020 + n.tickets.length + 1}`, ...x, status: "open", assignedTo: n.currentAdminId, createdAt: nowIso(), updatedAt: nowIso() };
      n.tickets.unshift(t); A(n, "ticket", t.id, "created", "", t.subject);
    }),
    updateTicket: (id, patch) => mutate("support", (n) => {
      const t = n.tickets.find((x) => x.id === id); if (!t) return "Ticket not found.";
      Object.assign(t, patch, { updatedAt: nowIso() });
    }),
    addAdmin: (x) => mutate("admin", (n) => {
      if (!x.name.trim() || !/^\S+@\S+\.\S+$/.test(x.email)) return "Enter a name and valid email.";
      if (n.admins.some((a) => a.email.toLowerCase() === x.email.toLowerCase())) return "Email already in use.";
      n.admins.push({ id: uid(), ...x, status: "active", createdAt: nowIso() }); A(n, "admin", x.email, "created", "", x.role);
    }),
    updateAdmin: (id, patch) => mutate("admin", (n) => {
      const a = n.admins.find((x) => x.id === id); if (!a) return "Admin not found.";
      if (a.id === n.currentAdminId && (patch.status === "disabled" || (patch.role && patch.role !== "admin"))) return "You cannot lock yourself out.";
      A(n, "admin", id, "updated", `${a.role}/${a.status}`, `${patch.role ?? a.role}/${patch.status ?? a.status}`);
      Object.assign(a, patch);
    }),
    addAccount: (name, identifier) => mutate("admin", (n) => {
      if (!name.trim() || !identifier.trim()) return "Name and identifier are required.";
      n.accounts.push({ id: uid(), name, identifier, status: "active" }); A(n, "payment_account", identifier, "created", "", name);
    }),
    setSettings: (s) => mutate("admin", (n) => { Object.assign(n.settings, s); A(n, "settings", "system", "updated", "", JSON.stringify(s)); }),
  };

  const ctx = useMemo(() => value, [db, toast, ready, auth, myPlayerId, pendingSignups, rejectReason]); // eslint-disable-line react-hooks/exhaustive-deps
  return <C.Provider value={ctx}>{children}</C.Provider>;
}
