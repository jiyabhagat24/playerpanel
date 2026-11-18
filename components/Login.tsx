"use client";
import { useEffect, useState, type ReactNode } from "react";
import { ShieldCheck, User } from "lucide-react";
import { motion } from "motion/react";
import { useStore } from "@/lib/store";
import DayClock from "./DayClock";
import { checkPlayer, cleanPhone } from "./PlayerDetailsForm";

const CLUB = "M50 8a18 18 0 0 1 16.5 25.2A18 18 0 1 1 56 63q1 14 8 29H36q7-15 8-29A18 18 0 1 1 33.5 33.2 18 18 0 0 1 50 8z";

export default function Login({ block }: { block?: "team-account" | "player-account" }) {
  const { auth, signInWithGoogle, requestAccess, signOut, rejectReason, refresh } = useStore();
  const [f, setF] = useState({ name: "", ig: "", phone: "", clubgg: "" });
  const [who, setWho] = useState<"team" | "player">("team");
  // Remember the choice across the Google redirect.
  useEffect(() => { try { if (localStorage.getItem("ops-who") === "player") setWho("player"); } catch {} }, []);
  const pick = (w: "team" | "player") => { setWho(w); try { localStorage.setItem("ops-who", w); } catch {} };
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  const google = async () => { try { localStorage.setItem("ops-who", who); } catch {} setBusy(true); setErr((await signInWithGoogle()) ?? ""); setBusy(false); };
  const request = async (e: React.FormEvent) => {
    e.preventDefault();
    const bad = f.name.trim().length < 2 ? "Enter your full name." : checkPlayer({ instagram: f.ig, clubggId: f.clubgg, phone: f.phone });
    if (bad) { setErr(bad); return; }
    setBusy(true); setErr("");
    setErr((await requestAccess({ name: f.name.trim(), instagram: f.ig.trim().replace(/^@/, ""), phone: f.phone.trim(), clubggId: f.clubgg.trim() })) ?? "");
    setBusy(false);
  };

  // Split screen: felt-green brand side (desktop only) + the sign-in column.
  const wrap = (children: ReactNode) => (
    <div className="dark min-h-screen bg-bg text-ink font-sans lg:grid lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden lg:flex flex-col justify-between overflow-hidden border-r border-line p-12 xl:p-16"
        style={{ backgroundColor: "rgb(var(--felt))", backgroundImage: "radial-gradient(900px 600px at 20% 0%, rgb(var(--felt-hi) / .9), transparent 65%), radial-gradient(600px 400px at 100% 100%, rgb(var(--brand) / .08), transparent 70%)" }}>
        <svg viewBox="0 0 100 100" aria-hidden className="pointer-events-none absolute -right-24 -bottom-28 h-[560px] w-[560px] text-ink/[.035]"><path d={CLUB} fill="currentColor" /></svg>
        <img src="/logo.svg" alt="7deuce" width={240} height={60} className="relative h-14 w-auto self-start" />
        <div className="relative max-w-md">
          <h2 className="font-display text-[44px] xl:text-[52px] leading-[1.02] font-semibold tracking-[-0.03em]">Every chip,<br />accounted for.</h2>
          <p className="mt-5 text-[15px] text-mute max-w-[42ch]">Payments, cashouts, credits and the weekly settlement for the 7deuce club, in one place.</p>
        </div>
        <div className="relative w-full max-w-[300px]"><DayClock /></div>
      </aside>
      <main className="glass-backdrop min-h-screen grid place-items-center px-4 py-10 sm:px-8">
        <div className="rise w-full max-w-[440px]">
          <img src="/logo.svg" alt="7deuce" width={200} height={50} className="lg:hidden h-12 w-auto mx-auto mb-10" />
          <div className="glass rounded-[32px] p-7 sm:p-9">{children}</div>
          <p className="mt-8 text-center text-xs text-mute"><a className="hover:text-ink underline-offset-4 hover:underline" href="/privacy.html">Privacy</a><span className="mx-2" aria-hidden>·</span><a className="hover:text-ink underline-offset-4 hover:underline" href="/terms.html">Terms</a></p>
        </div>
      </main>
    </div>
  );
  const head = (title: string, text: ReactNode) => (<div className="mb-7"><h1 className="font-display text-[30px] leading-[1.1] font-semibold tracking-[-0.02em]">{title}</h1><p className="mt-2 text-mute">{text}</p></div>);
  const primary = "btn btn-primary !h-12 !text-[14px]";
  const secondary = "btn !h-12 !px-5 !text-[14px]";
  const inp = "input !h-11 !rounded-xl";
  const Err = () => (err ? <p role="alert" className="text-red-400 text-[13px]">{err}</p> : null);

  if (block) return wrap(<>
    {head(block === "team-account" ? "This is a team account" : "This is a player account",
      block === "team-account" ? "Team accounts can't sign in as a player. Sign out, choose \"7deuce team\", and sign in again." : "Players can't sign in as team. Sign out, choose \"Player\", and sign in again.")}
    <button className={primary + " w-full"} onClick={signOut}>Sign out</button></>);
  // Team sign-in is for staff only: anyone else who got this far is not a team member.
  if (who === "team" && (auth === "noadmin" || auth === "pending" || auth === "rejected")) return wrap(<>
    {head("Team members only", <>This account isn&apos;t on the 7deuce team. If you are a player, switch to <b className="text-ink">Player</b>.</>)}
    <div className="flex gap-2"><button className={primary + " flex-1"} onClick={() => pick("player")}>I&apos;m a player</button><button className={secondary} onClick={signOut}>Sign out</button></div></>);
  if (auth === "pending") return wrap(<>
    {head("Request received", "Your account is waiting for approval by our team. You can sign in once it is approved.")}
    <div className="flex gap-2"><button className={primary + " flex-1"} onClick={() => refresh()}>Check again</button><button className={secondary} onClick={signOut}>Sign out</button></div></>);
  if (auth === "rejected") return wrap(<>
    {head("Request not approved", rejectReason ? `Reason: ${rejectReason}` : "Please contact us for details.")}
    <button className={secondary + " w-full"} onClick={signOut}>Sign out</button></>);
  if (auth === "noadmin") return wrap(<>
    {head("Request access", "This Google account isn't linked yet. Tell us who you are and our team will approve it.")}
    <form className="grid gap-4" onSubmit={request}>
      <label><span className="label">Full name</span><input className={inp} value={f.name} onChange={set("name")} required maxLength={80} autoComplete="name" /></label>
      <div className="grid grid-cols-2 gap-3">
        <label><span className="label">Instagram username</span><input className={inp} value={f.ig} onChange={set("ig")} required maxLength={41} placeholder="yourhandle" /></label>
        <label><span className="label">ClubGG Name</span><input className={inp} value={f.clubgg} onChange={set("clubgg")} required maxLength={40} placeholder="Your name on ClubGG" /></label>
      </div>
      <label><span className="label">Mobile number (10 digits)</span><input className={inp} type="tel" inputMode="numeric" value={f.phone} onChange={(e) => setF({ ...f, phone: cleanPhone(e.target.value) })} required maxLength={16} autoComplete="tel-national" placeholder="10-digit mobile number" /></label>
      <Err />
      <div className="flex gap-2 mt-1"><button className={primary + " flex-1"} disabled={busy}>{busy ? "Sending…" : "Request account"}</button><button type="button" className={secondary} onClick={signOut}>Sign out</button></div>
    </form></>);

  const doors = [{ v: "team" as const, name: "7deuce team", icon: ShieldCheck }, { v: "player" as const, name: "Player", icon: User }];
  return wrap(<>
    {head("Sign in", "Choose who you are, then continue with Google.")}
    <div role="radiogroup" aria-label="I am" className="glass-chip grid grid-cols-2 gap-1 p-1 rounded-full mb-5">
      {doors.map((d) => { const on = who === d.v; const I = d.icon; return (
        <button key={d.v} type="button" role="radio" aria-checked={on} onClick={() => pick(d.v)}
          className={`relative h-11 rounded-full flex items-center justify-center gap-2 text-[14px] font-semibold transition-colors ${on ? "text-ink" : "text-mute hover:text-ink"}`}>
          {on && <motion.span layoutId="door" className="absolute inset-0 rounded-full bg-[rgb(var(--rim)/.14)] shadow-[inset_0_1px_0_rgb(255_255_255/.22),0_2px_8px_rgb(0_0_0/.25)]" transition={{ type: "spring", stiffness: 520, damping: 40 }} />}
          <I size={16} className={`relative ${on ? "text-brand" : ""}`} aria-hidden /><span className="relative">{d.name}</span>
        </button>); })}
    </div>
    <button className="h-12 w-full rounded-full bg-[#fdfcf8] shadow-[inset_0_1px_0_#fff,0_8px_24px_-8px_rgb(0_0_0/.5)] text-[#0e2119] font-semibold flex items-center justify-center gap-3 hover:bg-white active:scale-[.98] transition disabled:opacity-60" onClick={google} disabled={busy}>
      <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" /><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z" /><path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z" /><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.9 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" /></svg>
      {busy ? "Opening Google…" : "Continue with Google"}</button>
    <div className="mt-3"><Err /></div>
    <p className="mt-4 text-[13px] text-mute">{who === "team" ? "Use your @7deuce.in Google account." : "New here? Continue with Google and request an account. Our team will approve it."}</p>
  </>);
}
