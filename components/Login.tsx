"use client";
import { useState, type ReactNode } from "react";
import { Hexagon } from "lucide-react";
import { useStore } from "@/lib/store";

export default function Login() {
  const { auth, signInWithGoogle, requestAccess, signOut, rejectReason, refresh } = useStore();
  const [f, setF] = useState({ name: "", ig: "", phone: "", clubgg: "" });
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  const google = async () => { setBusy(true); setErr((await signInWithGoogle()) ?? ""); setBusy(false); };
  const request = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    setErr((await requestAccess({ name: f.name.trim(), instagram: f.ig.trim().replace(/^@/, ""), phone: f.phone.trim(), clubggId: f.clubgg.trim() })) ?? "");
    setBusy(false);
  };

  const wrap = (children: ReactNode) => (
    <div className="min-h-screen grid place-items-center p-4">
      <div className="card w-full max-w-sm p-6">
        <div className="flex items-center gap-2.5 mb-5"><span className="grid place-items-center h-9 w-9 rounded-lg bg-brand text-white"><Hexagon size={17} /></span>
          <div><div className="font-semibold">PlayerOps</div><div className="text-[10px] tracking-widest text-mute">OPERATIONS PANEL</div></div></div>
        {children}
      </div>
    </div>
  );

  if (auth === "pending") return wrap(<>
    <h1 className="font-semibold mb-1">Request received</h1>
    <p className="text-mute mb-4">Your account is waiting for approval by our team. You can sign in to your account once it is approved.</p>
    <div className="flex gap-2"><button className="btn btn-primary" onClick={() => refresh()}>Check again</button><button className="btn" onClick={signOut}>Sign out</button></div></>);
  if (auth === "rejected") return wrap(<>
    <h1 className="font-semibold mb-1">Request not approved</h1>
    <p className="text-mute mb-4">{rejectReason ? `Reason: ${rejectReason}` : "Please contact us for details."}</p>
    <button className="btn" onClick={signOut}>Sign out</button></>);
  if (auth === "noadmin") return wrap(<>
    <h1 className="font-semibold mb-1">Request access</h1>
    <p className="text-mute mb-4 text-xs">This Google account isn&apos;t linked yet. Tell us who you are and our team will approve it.</p>
    <form className="grid gap-3" onSubmit={request}>
      <label><span className="label">Full name</span><input className="input" value={f.name} onChange={set("name")} required maxLength={80} /></label>
      <label><span className="label">Instagram username</span><input className="input" value={f.ig} onChange={set("ig")} required maxLength={40} /></label>
      <label><span className="label">Phone (optional)</span><input className="input" type="tel" value={f.phone} onChange={set("phone")} maxLength={30} /></label>
      <label><span className="label">ClubGG ID (optional)</span><input className="input" value={f.clubgg} onChange={set("clubgg")} maxLength={40} /></label>
      {err && <p role="alert" className="text-red-600 dark:text-red-400 text-xs">{err}</p>}
      <div className="flex gap-2"><button className="btn btn-primary flex-1 justify-center" disabled={busy}>{busy ? "Please wait…" : "Request account"}</button><button type="button" className="btn" onClick={signOut}>Sign out</button></div>
    </form></>);

  return wrap(<>
    <button className="btn w-full justify-center gap-2.5 h-11 bg-white text-neutral-900 border-neutral-200 hover:bg-neutral-100" onClick={google} disabled={busy}>
      <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" /><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z" /><path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z" /><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.9 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" /></svg>
      Sign in with Google</button>
    {err && <p role="alert" className="text-red-600 dark:text-red-400 text-xs mt-3">{err}</p>}
    <p className="text-xs text-mute mt-4">New here? Sign in with Google and you can request an account. Staff and players are approved by our team.</p></>);
}
