"use client";
import { useCallback, useEffect, useState } from "react";
import { Bell, BellOff, Smartphone, ExternalLink } from "lucide-react";
import { useStore } from "@/lib/store";
import { supabase } from "@/lib/supabase";

type State = "checking" | "ok" | "ask" | "denied" | "ios-install" | "inapp" | "unsupported" | "error";
const PUB = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
const b64 = (s: string) => { const p = "=".repeat((4 - (s.length % 4)) % 4); const raw = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(raw, (c) => c.charCodeAt(0)); };

function detect(): State {
  const ua = navigator.userAgent;
  if (/Instagram|FBAN|FBAV|Line\//i.test(ua)) return "inapp";
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const installed = matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
  if (ios && !installed) return "ios-install";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  return Notification.permission === "granted" ? "ok" : Notification.permission === "denied" ? "denied" : "ask";
}

/** Asks everyone signed in to turn on phone notifications. Mandatory where the phone supports it; guidance otherwise. */
export default function NotifyGate({ who }: { who: "team" | "player" }) {
  const { live, auth } = useStore();
  const [state, setState] = useState<State>("checking");
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const [skipped, setSkipped] = useState(() => { try { return sessionStorage.getItem("ops-notify-skip") === "1"; } catch { return false; } });

  // Register this browser for pushes and remember it for the signed-in person.
  const subscribe = useCallback(async () => {
    const reg = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(PUB!) }));
    if (!live || !supabase) return;
    const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
    const { error } = await supabase.rpc("save_push_subscription", { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_ua: navigator.userAgent });
    if (error) throw new Error(error.message);
  }, [live]);

  const check = useCallback(async () => {
    const s = detect();
    if (s === "ok") { try { await subscribe(); } catch (e) { setErr((e as Error).message); setState("error"); return; } }
    setState(s);
  }, [subscribe]);

  useEffect(() => {
    if (!PUB || (live && auth !== "ready")) return;
    check();
    // If they change the permission in browser settings, update straight away.
    let perm: PermissionStatus | undefined;
    navigator.permissions?.query({ name: "notifications" as PermissionName }).then((p) => { perm = p; p.onchange = () => check(); }).catch(() => {});
    const onFocus = () => check();
    window.addEventListener("focus", onFocus);
    return () => { window.removeEventListener("focus", onFocus); if (perm) perm.onchange = null; };
  }, [live, auth, check]);

  const turnOn = async () => {
    setBusy(true); setErr("");
    try {
      const p = await Notification.requestPermission();
      if (p === "granted") { await subscribe(); setState("ok"); } else setState(p === "denied" ? "denied" : "ask");
    } catch (e) { setErr((e as Error).message); setState("error"); }
    setBusy(false);
  };
  const skip = () => { try { sessionStorage.setItem("ops-notify-skip", "1"); } catch {} setSkipped(true); };

  if (!PUB || state === "checking" || state === "ok") return null;
  // The demo copy can always be skipped (no real notifications there); on the live site "ask" and "denied" are mandatory.
  const optional = !live || state === "inapp" || state === "ios-install" || state === "unsupported" || state === "error";
  if (optional && skipped) return null;

  const why = who === "team" ? "Get an alert on your phone for new player requests and chat messages, even when the panel is closed."
    : "Get an alert on your phone when we reply, add a credit or pay your weekly settlement.";
  const android = /Android/i.test(typeof navigator !== "undefined" ? navigator.userAgent : "");
  const ios = typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent);

  return (
    <div className="fade fixed inset-0 z-[80] grid place-items-center p-4 bg-[rgb(6_17_13/.55)] backdrop-blur-[8px]" role="dialog" aria-modal="true" aria-labelledby="notify-title">
      <div className="rise glass-strong w-full max-w-[420px] rounded-[28px] p-7 text-center">
        <div className="mx-auto mb-4 h-14 w-14 rounded-2xl grid place-items-center bg-brand/15 text-brand">
          {state === "denied" ? <BellOff size={26} aria-hidden /> : state === "ios-install" ? <Smartphone size={26} aria-hidden /> : state === "inapp" ? <ExternalLink size={26} aria-hidden /> : <Bell size={26} aria-hidden />}
        </div>
        {state === "ask" && (<>
          <h2 id="notify-title" className="font-display text-[22px] font-semibold tracking-[-0.01em]">Turn on notifications</h2>
          <p className="text-mute mt-2">{why}</p>
          <button className="btn btn-primary !h-12 w-full mt-6 !text-[15px]" onClick={turnOn} disabled={busy} autoFocus>{busy ? "Waiting for your phone…" : "Turn on notifications"}</button>
          <p className="text-xs text-mute mt-3">Your phone will ask next. Tap <b className="text-ink">Allow</b>.</p>
          {!live && <button className="btn !h-11 w-full mt-3" onClick={skip}>Continue for now (demo only)</button>}
        </>)}
        {state === "denied" && (<>
          <h2 id="notify-title" className="font-display text-[22px] font-semibold tracking-[-0.01em]">Notifications are blocked</h2>
          <p className="text-mute mt-2">You need notifications on to use 7deuce. Turn them back on:</p>
          <ol className="text-left text-[13.5px] mt-4 space-y-2 glass-chip rounded-2xl p-4 list-decimal list-inside">
            {ios ? (<><li>Open your phone&apos;s <b>Settings</b> → <b>Notifications</b></li><li>Tap <b>7deuce</b> → turn on <b>Allow Notifications</b></li></>)
              : android ? (<><li>Tap the <b>lock icon</b> (or ⋮ → <b>Settings</b>) next to the address bar</li><li><b>Permissions</b> → <b>Notifications</b> → <b>Allow</b></li></>)
              : (<><li>Click the <b>lock icon</b> left of the address bar</li><li>Set <b>Notifications</b> to <b>Allow</b></li></>)}
            <li>Come back here and tap <b>Check again</b></li>
          </ol>
          <button className="btn btn-primary !h-12 w-full mt-5" onClick={() => check()}>Check again</button>
          {!live && <button className="btn !h-11 w-full mt-2" onClick={skip}>Continue for now (demo only)</button>}
        </>)}
        {state === "ios-install" && (<>
          <h2 id="notify-title" className="font-display text-[22px] font-semibold tracking-[-0.01em]">Add 7deuce to your Home Screen</h2>
          <p className="text-mute mt-2">On iPhone, notifications work once 7deuce is on your Home Screen.</p>
          <ol className="text-left text-[13.5px] mt-4 space-y-2 glass-chip rounded-2xl p-4 list-decimal list-inside">
            <li>In <b>Safari</b>, tap the <b>Share</b> button (square with an arrow)</li>
            <li>Tap <b>Add to Home Screen</b> → <b>Add</b></li>
            <li>Open <b>7deuce</b> from your Home Screen and turn on notifications</li>
          </ol>
          <button className="btn !h-11 w-full mt-5" onClick={skip}>Continue for now</button>
        </>)}
        {state === "inapp" && (<>
          <h2 id="notify-title" className="font-display text-[22px] font-semibold tracking-[-0.01em]">Open in your browser</h2>
          <p className="text-mute mt-2">You opened 7deuce inside Instagram. To get notifications, open it in {ios ? "Safari" : "Chrome"}: tap <b className="text-ink">⋯</b> at the top → <b className="text-ink">Open in {ios ? "external browser" : "Chrome"}</b>.</p>
          <button className="btn !h-11 w-full mt-5" onClick={skip}>Continue for now</button>
        </>)}
        {state === "unsupported" && (<>
          <h2 id="notify-title" className="font-display text-[22px] font-semibold tracking-[-0.01em]">Notifications not available here</h2>
          <p className="text-mute mt-2">This browser can&apos;t show notifications. Open 7deuce in Chrome (Android) or add it to your Home Screen from Safari (iPhone).</p>
          <button className="btn !h-11 w-full mt-5" onClick={skip}>Continue for now</button>
        </>)}
        {state === "error" && (<>
          <h2 id="notify-title" className="font-display text-[22px] font-semibold tracking-[-0.01em]">Couldn&apos;t turn on notifications</h2>
          <p className="text-mute mt-2">{err || "Something went wrong."}</p>
          <button className="btn btn-primary !h-11 w-full mt-5" onClick={() => check()}>Try again</button>
          <button className="btn !h-11 w-full mt-2" onClick={skip}>Continue for now</button>
        </>)}
      </div>
    </div>
  );
}
