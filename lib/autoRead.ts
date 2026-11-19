"use client";
import { PROOF_BUCKET, supabase } from "./supabase";
import { parseReceipt, toOcrImage } from "./ocr";
import type { Payment, PaymentAccount } from "./types";

/** What the screenshot reading found, ready to drop into the payment details form. */
export type Read = { amount?: number; utr?: string; time?: string; accountId?: string; paidTo?: string; ours?: boolean; found: string[] };

/** Our account for a UPI ID read from a screenshot. Masked IDs match on the visible ending plus the same bank handle. */
export function matchAccount(upis: string[], accounts: PaymentAccount[]) {
  for (const u of upis) {
    const [local, handle] = u.split("@"); const tail = local.replace(/^[^a-z0-9]*[._-]*/i, "");
    const hit = accounts.find((a) => { const [al, ah] = a.identifier.toLowerCase().split("@"); return ah === handle && (al === local || (tail.length >= 3 && al.endsWith(tail))); });
    if (hit) return hit;
  }
}

// One reading per payment, shared: the background pre-read and the open payment window use the same result.
const cache = new Map<string, Promise<Read>>();

async function read(p: Payment, accounts: PaymentAccount[]): Promise<Read> {
  if (!supabase || !p.proofUrl) throw new Error("No screenshot to read.");
  const chat = p.proofUrl.startsWith("chat-images/");
  const dl = await supabase.storage.from(chat ? "chat-images" : PROOF_BUCKET).download(chat ? p.proofUrl.slice(12) : p.proofUrl);
  if (dl.error) throw new Error(dl.error.message);
  const image = await toOcrImage(dl.data);
  const { data: { session } } = await supabase.auth.getSession();
  const res = await fetch("/api/read-proof", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token}` }, body: JSON.stringify({ image }) });
  const j = await res.json();
  if (!res.ok) throw new Error(j.error ?? "Could not read the screenshot.");
  const g = parseReceipt(j.lines as string[]);
  const acct = matchAccount(g.upis ?? [], accounts);
  return { amount: g.amount, utr: g.utr, time: g.time, accountId: acct?.id, paidTo: [g.payee, g.upi].filter(Boolean).join(" · ") || undefined, ours: !!acct, found: [g.amount && "amount", g.utr && "UTR", g.time && "time", acct && "account"].filter(Boolean) as string[] };
}

/** Read a payment's screenshot once; later calls get the same (possibly still running) reading. Failures can be retried. */
export function readScreenshot(p: Payment, accounts: PaymentAccount[], again = false): Promise<Read> {
  if (again) cache.delete(p.id);
  let r = cache.get(p.id);
  if (!r) { r = read(p, accounts); cache.set(p.id, r); r.catch(() => cache.delete(p.id)); }
  return r;
}

/** Background pre-read: start reading new screenshot payments one after another, newest first. */
let running = false;
export async function preRead(pays: Payment[], accounts: PaymentAccount[]) {
  if (running) return;
  running = true;
  try {
    for (const p of pays.filter((x) => !cache.has(x.id)).slice(0, 5)) await readScreenshot(p, accounts).catch(() => {});
  } finally { running = false; }
}
