"use client";
import { useEffect, useState, type ReactNode } from "react";
import { ShieldCheck } from "lucide-react";
import { useStore } from "@/lib/store";

export default function Login() {
  const { auth, signIn, signInWithGoogle, requestAccess, signOut, rejectReason, refresh } = useStore();
  const [f, setF] = useState({ name: "", ig: "", phone: "", clubgg: "" });
  const [who, setWho] = useState<"team" | "player">("team");
  // Remember the choice across the Google redirect.
  useEffect(() => { try { if (localStorage.getItem("ops-who") === "player") setWho("player"); } catch {} }, []);
  const pick = (w: "team" | "player") => { setWho(w); try { localStorage.setItem("ops-who", w); } catch {} };
  const [cred, setCred] = useState({ email: "", pw: "" });
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  const google = async () => { setBusy(true); setErr((await signInWithGoogle()) ?? ""); setBusy(false); };
  const passwordSignIn = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(""); setErr((await signIn(cred.email.trim(), cred.pw)) ?? ""); setBusy(false);
  };
  const request = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    setErr((await requestAccess({ name: f.name.trim(), instagram: f.ig.trim().replace(/^@/, ""), phone: f.phone.trim(), clubggId: f.clubgg.trim() })) ?? "");
    setBusy(false);
  };

  const wrap = (children: ReactNode) => (
    <div className="min-h-screen grid place-items-center p-4 bg-[#0b1220] text-[#e6edf3]">
      <div className="w-full max-w-[504px]">
        <div className="rounded-[36px] bg-[#070c17] h-40 grid place-items-center mb-8">
          <div className="flex items-center gap-4">
            <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#34d399" /><stop offset="1" stopColor="#047857" /></linearGradient></defs>
              <rect width="64" height="64" rx="18" fill="url(#lg)" /><circle cx="32" cy="32" r="22" fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="2" strokeDasharray="6 5" />
              <path d="M32 14c-6 8-15 12-15 20 0 5 4 8 8 8 2.5 0 4.6-1 6-2.8-.4 4-1.6 6.800-4 8.800h10c-2.400-2-3.600-4.800-4-8.800 1.400 1.800 3.500 2.800 6 2.800 4 0 8-3 8-8 0-8-9-12-15-20z" fill="#fff" /></svg>
            <div><div className="text-3xl font-extrabold tracking-tight text-white leading-none">7deuce<span className="text-[#34d399]">Ops</span></div>
              <div className="text-[11px] font-semibold tracking-[.2em] text-[#6ee7b7] mt-1.5">OPERATIONS PANEL</div></div></div>
        </div>
        {children}
      </div>
    </div>
  );
  const card = "rounded-2xl border border-white/10 bg-[#111a2e] p-7 grid gap-4";
  const inp = "w-full h-12 rounded-xl bg-[#16213a] border border-white/10 px-4 text-sm outline-none focus:border-[#059669]";
  const lbl = "block text-xs font-semibold text-[#cbd5e1] mb-1.5";
  const gold = "h-12 rounded-xl font-semibold text-white bg-gradient-to-r from-[#059669] to-[#047857] disabled:opacity-60";

  // Team sign-in is for staff only: anyone else who got this far is not a team member.
  if (who === "team" && (auth === "noadmin" || auth === "pending" || auth === "rejected")) return wrap(<div className={card}>
    <h1 className="text-lg font-semibold mb-1 text-white">Team members only</h1>
    <p className="text-[#8b9ab3] mb-4 text-xs">This account isn&apos;t a 7deuce team member. If you are a player, sign out and choose <b>Players</b> in the dropdown.</p>
    <div className="flex gap-2"><button className={gold + " flex-1"} onClick={() => { pick("player"); }}>I&apos;m a player</button><button className="h-12 rounded-xl px-5 border border-white/10 text-sm" onClick={signOut}>Sign out</button></div></div>);
  if (auth === "pending") return wrap(<div className={card}>
    <h1 className="text-lg font-semibold mb-1 text-white">Request received</h1>
    <p className="text-[#8b9ab3] mb-4">Your account is waiting for approval by our team. You can sign in to your account once it is approved.</p>
    <div className="flex gap-2"><button className={gold + " px-5"} onClick={() => refresh()}>Check again</button><button className="h-12 rounded-xl px-5 border border-white/10 text-sm" onClick={signOut}>Sign out</button></div></div>);
  if (auth === "rejected") return wrap(<div className={card}>
    <h1 className="text-lg font-semibold mb-1 text-white">Request not approved</h1>
    <p className="text-[#8b9ab3] mb-4">{rejectReason ? `Reason: ${rejectReason}` : "Please contact us for details."}</p>
    <button className="h-12 rounded-xl px-5 border border-white/10 text-sm" onClick={signOut}>Sign out</button></div>);
  if (auth === "noadmin") return wrap(<div className={card}>
    <h1 className="text-lg font-semibold mb-1 text-white">Request access</h1>
    <p className="text-[#8b9ab3] mb-4 text-xs">This Google account isn&apos;t linked yet. Tell us who you are and our team will approve it.</p>
    <form className="grid gap-3" onSubmit={request}>
      <label><span className={lbl}>Full name</span><input className={inp} value={f.name} onChange={set("name")} required maxLength={80} /></label>
      <label><span className={lbl}>Instagram username</span><input className={inp} value={f.ig} onChange={set("ig")} required maxLength={40} /></label>
      <label><span className={lbl}>Phone (optional)</span><input className={inp} type="tel" value={f.phone} onChange={set("phone")} maxLength={30} /></label>
      <label><span className={lbl}>ClubGG ID (optional)</span><input className={inp} value={f.clubgg} onChange={set("clubgg")} maxLength={40} /></label>
      {err && <p role="alert" className="text-red-600 dark:text-red-400 text-xs">{err}</p>}
      <div className="flex gap-2"><button className={gold + " flex-1"} disabled={busy}>{busy ? "Please wait…" : "Request account"}</button><button type="button" className="h-12 rounded-xl px-5 border border-white/10 text-sm" onClick={signOut}>Sign out</button></div>
    </form></div>);

  return wrap(<>
    <span className="block text-[11px] font-bold tracking-widest text-[#6b7fa0] mb-2">I AM</span>
    <select className={inp + " font-semibold mb-4"} value={who} onChange={(e) => pick(e.target.value as "team" | "player")}>
      <option value="team">7deuce team</option><option value="player">Players</option></select>
    <div className={card}>
      <div className="flex items-center gap-2 text-sm font-semibold text-[#cbd5e1]"><ShieldCheck size={16} className="text-[#34d399]" />{who === "team" ? "7deuce team" : "Players"}</div>
      <button className="h-[50px] w-full rounded-xl bg-white text-neutral-900 font-semibold flex items-center justify-center gap-3 disabled:opacity-60" onClick={google} disabled={busy}>
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" /><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z" /><path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z" /><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.9 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" /></svg>
        Sign in with Google</button>
      <div className="flex items-center gap-3 text-[10px] font-bold tracking-widest text-[#6b7fa0]"><span className="flex-1 h-px bg-white/10" />OR WITH A PASSWORD<span className="flex-1 h-px bg-white/10" /></div>
      <form className="grid gap-3" onSubmit={passwordSignIn}>
        <label><span className={lbl}>Email Address</span><input className={inp} type="email" autoComplete="username" placeholder={who === "team" ? "you@7deuce.in" : "you@example.com"} value={cred.email} onChange={(e) => setCred({ ...cred, email: e.target.value })} required /></label>
        <label><span className={lbl}>Password</span><input className={inp} type="password" autoComplete="current-password" placeholder="••••••••" value={cred.pw} onChange={(e) => setCred({ ...cred, pw: e.target.value })} required /></label>
        <button className={gold} disabled={busy}>{busy ? "Please wait…" : "Sign in →"}</button>
      </form>
      {err && <p role="alert" className="text-red-400 text-xs">{err}</p>}
      <p className="text-xs text-[#8b9ab3]">{who === "team" ? "Use your @7deuce.in Google account." : "New here? Sign in with Google and request an account. Our team will approve it."}</p>
    </div></>);
}
