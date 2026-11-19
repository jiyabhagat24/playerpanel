export type Role = "admin" | "employee" | "player";
export type PaymentStatus = "pending" | "under_review" | "verified" | "rejected" | "duplicate" | "mismatch";
export type CalcStatus = "pending" | "under_review" | "approved" | "settled";
export type Permission =
  | "verify_payment" | "create_payment" | "merchant_records" | "manage_players"
  | "credits" | "rake" | "settlement" | "support" | "admin";

export interface Admin { id: string; name: string; email: string; role: "admin" | "employee"; status: "active" | "disabled"; createdAt: string; removedAt?: string | null; chatName?: string | null }
export type PlayerGroup = "daily" | "high_stakes" | "agent" | "in_house";
export const PLAYER_GROUPS: [PlayerGroup, string][] = [["daily", "Daily Grinders"], ["high_stakes", "High Stakes"], ["agent", "Agents"], ["in_house", "In-House Players"]];
export interface Player {
  id: string; code: string; name: string; instagram: string; phone: string; clubggId: string;
  rakebackPct: number; status: "active" | "inactive"; notes: string; createdAt: string; hasLogin?: boolean; deletedAt?: string | null; payoutUpi?: string;
}
export interface PaymentAccount { id: string; name: string; identifier: string; status: "active" | "disabled" }
/** Authorized merchant/bank record: the source of truth for verification. */
export interface MerchantTxn { id: string; accountId: string; utr: string; amount: number; ts: string; usedBy: string | null }
export interface PaymentLog { action: string; adminId: string; reason: string; ts: string }
export interface Payment {
  id: string; code: string; playerId: string; accountId: string; amount: number; utr: string;
  paymentTs: string; proofUrl: string | null; proofSuspect: boolean; paidTo?: string | null; source?: "staff" | "chat"; status: PaymentStatus;
  verifiedBy: string | null; verifiedAt: string | null; rejectionReason: string; createdAt: string; log: PaymentLog[];
}
export interface RakeRecord { id: string; playerId: string; weekStart: string; weekEnd: string; rake: number }
export interface Credit {
  id: string; playerId: string; amount: number; date: string; reason: string;
  status: "pending" | "approved" | "rejected"; approvedBy: string | null; notes: string; createdAt: string;
  /** Credit list section. A credit with no playerId goes to holderName (an agent, "Club expense"...), not a player. */
  group?: PlayerGroup; holderName?: string;
}
export interface Calc {
  id: string; playerId: string; weekStart: string; weekEnd: string; rake: number; pct: number;
  gross: number; credits: number; net: number; status: CalcStatus; calculatedAt: string;
}
export interface Settlement { id: string; playerId: string; calcId: string; amount: number; approvedBy: string; settledAt: string | null }
export type LedgerType = "deposit" | "verified_payment" | "credit" | "rake" | "gross_rakeback" | "settlement" | "adjustment";
export interface LedgerEntry { id: string; playerId: string | null; type: LedgerType; amount: number; ref: string; description: string; by: string; at: string }
export interface Ticket {
  id: string; code: string; playerId: string; subject: string; description: string; category: string;
  status: "open" | "in_progress" | "waiting" | "resolved"; assignedTo: string | null; createdAt: string; updatedAt: string;
}
export interface AuditLog { id: string; actor: string; entity: string; entityId: string; action: string; oldValue: string; newValue: string; reason: string; at: string }

export interface DB {
  admins: Admin[]; players: Player[]; accounts: PaymentAccount[]; merchant: MerchantTxn[]; payments: Payment[];
  rake: RakeRecord[]; credits: Credit[]; calcs: Calc[]; settlements: Settlement[]; ledger: LedgerEntry[];
  tickets: Ticket[]; audit: AuditLog[]; settings: { defaultRakeback: number; timeToleranceMin: number };
  currentAdminId: string;
}
