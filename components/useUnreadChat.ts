"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";

/**
 * Player side: how many team messages arrived since the player last looked at their chat.
 * "Last looked" is remembered in this browser; the count clears once the chat is on screen.
 */
export function useUnreadChat(playerId: string | null, enabled: boolean) {
  const key = "ops-chat-seen-" + playerId;
  // Demo copy (no live chat): start with a sample count so the badge can be seen and cleared.
  const [unread, setUnread] = useState(enabled ? 0 : 2);
  const chatRef = useRef<HTMLDivElement>(null);
  // Demo only: wait for the first scroll/click so the sample badge is visible before it clears.
  const armed = useRef(enabled);
  useEffect(() => {
    if (enabled) return;
    const arm = () => { armed.current = true; const r = chatRef.current?.getBoundingClientRect(); if (r && r.top < window.innerHeight && r.bottom > 0) markSeenRef.current(); };
    window.addEventListener("scroll", arm, { passive: true }); window.addEventListener("pointerdown", arm);
    return () => { window.removeEventListener("scroll", arm); window.removeEventListener("pointerdown", arm); };
  }, [enabled]);
  const seen = () => { try { return localStorage.getItem(key) ?? "1970-01-01T00:00:00Z"; } catch { return "1970-01-01T00:00:00Z"; } };

  const count = useCallback(async () => {
    if (!enabled || !playerId || !supabase) return;
    const { count: n } = await supabase.from("player_messages").select("id", { count: "exact", head: true })
      .eq("player_id", playerId).eq("sender_role", "staff").is("unsent_at", null).gt("created_at", seen());
    setUnread(n ?? 0);
  }, [enabled, playerId]); // eslint-disable-line react-hooks/exhaustive-deps

  const markSeen = useCallback(() => {
    if (document.hidden || !armed.current) return;
    try { localStorage.setItem(key, new Date().toISOString()); } catch {}
    setUnread(0);
  }, [key]);
  const markSeenRef = useRef(markSeen); markSeenRef.current = markSeen;

  // Live: recount on every message change in this player's chat; slow timer as a safety net.
  useEffect(() => {
    if (!enabled || !playerId || !supabase) return;
    count();
    const ch = supabase.channel("unread-" + playerId)
      .on("postgres_changes", { event: "*", schema: "public", table: "player_messages", filter: "player_id=eq." + playerId }, count).subscribe();
    const t = setInterval(count, 60000);
    return () => { clearInterval(t); supabase!.removeChannel(ch); };
  }, [enabled, playerId, count]);

  // Seen = the chat card is at least partly on screen while the tab is visible.
  useEffect(() => {
    const el = chatRef.current; if (!el) return;
    let visible = false;
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) markSeen(); }, { threshold: 0.25 });
    io.observe(el);
    const onVis = () => { if (visible) markSeen(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { io.disconnect(); document.removeEventListener("visibilitychange", onVis); };
  }, [markSeen]);
  // While the chat is on screen, new messages are read straight away.
  useEffect(() => {
    if (!unread || !chatRef.current) return;
    const r = chatRef.current.getBoundingClientRect();
    if (r.top < window.innerHeight && r.bottom > 0) markSeen();
  }, [unread, markSeen]);

  // Browser tab title shows the count, e.g. "(2) 7deuce".
  useEffect(() => { document.title = unread ? `(${unread}) 7deuce` : "7deuce"; return () => { document.title = "7deuce"; }; }, [unread]);

  return { unread, chatRef };
}
