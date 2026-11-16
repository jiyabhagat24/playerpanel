import type { DB, Payment, Permission, Role } from "./types";
import { toPaise } from "./calc";

const STAFF: Role[] = ["admin", "employee"];
const ADMIN: Role[] = ["admin"];
export const PERMS: Record<Permission, Role[]> = {
  verify_payment: STAFF, create_payment: STAFF, merchant_records: STAFF, manage_players: STAFF, rake: STAFF, support: STAFF,
  credits: STAFF, settlement: ADMIN, admin: ADMIN,
};
export const can = (role: Role, p: Permission) => PERMS[p].includes(role);

export const ROLE_DESC: Record<Role, string> = {
  admin: "Everything: credits, settlements, admins, accounts and settings",
  employee: "Daily operations: players, payments and verification, rake entry, credits, support. They can calculate a week and send it to review; only admins approve and settle, delete records or change settings",
  player: "Sees only their own profile, payments, credits and settlements (read-only)",
};

export type FlagKind =
  | "Amount mismatch" | "UTR mismatch" | "Duplicate UTR" | "Transaction not found" | "Time mismatch"
  | "Details needed" | "Suspicious proof" | "Already used transaction" | "Account mismatch" | "Manual review required";

export interface Check { flags: FlagKind[]; blocking: boolean; txn: DB["merchant"][number] | null }

/**
 * Compare a payment claim to the authorized merchant records. The screenshot is never an input to
 * the outcome: `proofSuspect` is only an advisory flag that asks for a human look.
 */
export function checkPayment(db: DB, p: Payment): Check {
  const flags: FlagKind[] = [];
  // Chat screenshots arrive with no amount/UTR yet; nothing can be matched until staff read them off the image.
  if (!p.utr.trim() || !(p.amount > 0)) return { flags: ["Details needed"], blocking: true, txn: null };
  const upper = p.utr.trim().toUpperCase();
  const dup = db.payments.some((o) => o.id !== p.id && o.utr.trim().toUpperCase() === upper && o.status !== "rejected" && (p.status !== "verified" || o.status === "verified"));
  if (dup) flags.push("Duplicate UTR");

  let txn = db.merchant.find((t) => t.utr.toUpperCase() === upper) ?? null;
  if (!txn) {
    const near = db.merchant.find((t) => toPaise(t.amount) === toPaise(p.amount) && !t.usedBy && Math.abs(+new Date(t.ts) - +new Date(p.paymentTs)) < 30 * 60000);
    flags.push(near ? "UTR mismatch" : "Transaction not found");
  } else {
    if (txn.usedBy && txn.usedBy !== p.id) flags.push("Already used transaction");
    if (toPaise(txn.amount) !== toPaise(p.amount)) flags.push("Amount mismatch");
    if (txn.accountId !== p.accountId) flags.push("Account mismatch");
    if (Math.abs(+new Date(txn.ts) - +new Date(p.paymentTs)) > db.settings.timeToleranceMin * 60000) flags.push("Time mismatch");
  }
  if (p.proofSuspect) flags.push("Suspicious proof");
  return { flags, blocking: flags.some((f) => f !== "Suspicious proof"), txn };
}
