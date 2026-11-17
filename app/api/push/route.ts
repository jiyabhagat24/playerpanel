import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import * as webpush from "web-push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Note = { title: string; body: string; url: string; tag?: string };
const inr = (n: number) => "₹" + Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const clip = (s: string, n = 120) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

/**
 * Called by the database (pg_net trigger notify_push) when something happens. Works out who should hear about it
 * and sends a phone notification to every browser they allowed. Requires env: NEXT_PUBLIC_VAPID_PUBLIC_KEY,
 * VAPID_PRIVATE_KEY, PUSH_SECRET (same as the vault secret "push_secret"), SUPABASE_SERVICE_ROLE_KEY.
 */
export async function POST(req: Request) {
  const { PUSH_SECRET, VAPID_PRIVATE_KEY, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!PUSH_SECRET || !VAPID_PRIVATE_KEY || !SUPABASE_SERVICE_ROLE_KEY || !pub || !url) return NextResponse.json({ error: "push not configured" }, { status: 503 });
  if (req.headers.get("x-push-secret") !== PUSH_SECRET) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const { table, record: r } = (await req.json()) as { table: string; record: Record<string, any> };
  const sb = createClient(url, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const staffIds = async () => ((await sb.from("admins").select("auth_user_id").eq("status", "active").is("removed_at", null)).data ?? []).map((a) => a.auth_user_id).filter(Boolean) as string[];
  const player = async (id: string) => (await sb.from("players").select("name, auth_user_id").eq("id", id).maybeSingle()).data;

  let to: string[] = []; let note: Note | null = null;
  if (table === "player_messages") {
    const what = r.kind === "image" ? "Sent a screenshot" : r.kind === "upi" ? "Shared a UPI ID" : clip(String(r.body ?? ""));
    if (r.sender_role === "player") {
      const p = await player(r.player_id);
      to = await staffIds();
      note = { title: `${p?.name ?? "A player"} sent a message`, body: what, url: "/chat", tag: "chat-" + r.player_id };
    } else {
      const p = await player(r.player_id);
      to = p?.auth_user_id ? [p.auth_user_id] : [];
      note = { title: `New message from ${r.sender_name || "7deuce team"}`, body: what, url: "/#chat", tag: "chat" };
    }
  } else if (table === "player_signups") {
    to = await staffIds();
    note = { title: "New player request", body: `${r.name} · Instagram @${r.instagram_username}${r.clubgg_id ? " · ClubGG " + r.clubgg_id : ""}`, url: "/players", tag: "signup" };
  } else if (table === "credits" && r.player_id) {
    const p = await player(r.player_id);
    to = p?.auth_user_id ? [p.auth_user_id] : [];
    note = { title: "Credit added", body: `${inr(r.amount)} credit was added to your account.`, url: "/" };
  } else if (table === "cashout_payments" && r.kind === "buyin") {
    // Player-to-player payment: ask the receiving player to confirm; if they say not received, alert the team.
    const { data: co } = await sb.from("cashouts").select("player_id, display_name").eq("id", r.cashout_id).maybeSingle();
    const from = r.from_player_id ? (await player(r.from_player_id))?.name ?? "A player" : "A player";
    if (r.receiver_status === "pending" && co?.player_id) {
      const rec = await player(co.player_id);
      to = rec?.auth_user_id ? [rec.auth_user_id] : [];
      note = { title: "Did you receive this payment?", body: `${from} says they paid you ${inr(r.amount)}. Tap to confirm.`, url: "/", tag: "transfer-" + r.id };
    } else if (r.receiver_status === "disputed") {
      to = await staffIds();
      note = { title: "Not received", body: `${co?.display_name ?? "A player"} says ${inr(r.amount)} from ${from} never arrived${r.receiver_note ? `: "${clip(String(r.receiver_note), 60)}"` : ""}.`, url: "/cashout", tag: "dispute-" + r.id };
    }
  } else if (table === "settlements" && r.settled_at) {
    const p = await player(r.player_id);
    to = p?.auth_user_id ? [p.auth_user_id] : [];
    note = { title: "Weekly settlement done", body: `Your settlement of ${inr(r.amount)} has been paid.`, url: "/" };
  }
  // Nobody is notified about their own action.
  to = to.filter((id) => id && id !== r.sender_id);
  if (!note || !to.length) return NextResponse.json({ sent: 0 });

  const { data: subs } = await sb.from("push_subscriptions").select("id, endpoint, p256dh, auth").in("auth_user_id", to);
  webpush.setVapidDetails("https://www.7deuce.in", pub, VAPID_PRIVATE_KEY);
  let sent = 0; const gone: string[] = [];
  await Promise.all((subs ?? []).map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(note), { TTL: 86400, urgency: "high" });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) gone.push(s.id); // permission revoked or app removed
    }
  }));
  if (gone.length) await sb.from("push_subscriptions").delete().in("id", gone);
  return NextResponse.json({ sent, removed: gone.length });
}
