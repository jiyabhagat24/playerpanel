"use client";
import { useState, type ReactNode } from "react";
import { Hexagon } from "lucide-react";
import { useStore } from "@/lib/store";

export default function Login() {
  const { auth, signIn, signUp, signOut, rejectReason, refresh } = useStore();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [f, setF] = useState({ email: "", pw: "", name: "", ig: "", phone: "", clubgg: "" });
  const [err, setErr] = useState(""); const [info, setInfo] = useState(""); const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(""); setInfo("");
    if (mode === "in") setErr((await signIn(f.email, f.pw)) ?? "");
    else if (f.pw.length < 8) setErr("Use a password of at least 8 characters.");
    else {
      const r = await signUp(f.email, f.pw, { name: f.name.trim(), instagram: f.ig.trim().replace(/^@/, ""), phone: f.phone.trim(), clubggId: f.clubgg.trim() });
      if (r.error) setErr(r.error);
      else if (r.confirm) setInfo("Check your email and confirm your address, then sign in. Your request is filed when you first sign in.");
    }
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
    <p className="mb-3">You are signed in, but this account is not linked to an admin, employee or approved player.</p>
    <button className="btn" onClick={signOut}>Sign out</button></>);

  return wrap(<>
    <div className="flex gap-1 mb-4 p-1 bg-panel2 rounded-lg" role="tablist">
      {(["in", "up"] as const).map((m) => <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setErr(""); setInfo(""); }}
        className={`flex-1 h-8 rounded-md text-[13px] font-medium ${mode === m ? "bg-panel shadow-sm" : "text-mute"}`}>{m === "in" ? "Sign in" : "Create account"}</button>)}
    </div>
    <form className="grid gap-3" onSubmit={submit}>
      {mode === "up" && <>
        <label><span className="label">Full name</span><input className="input" value={f.name} onChange={set("name")} required maxLength={80} /></label>
        <label><span className="label">Instagram username</span><input className="input" value={f.ig} onChange={set("ig")} required maxLength={40} /></label>
        <label><span className="label">Phone (optional)</span><input className="input" type="tel" value={f.phone} onChange={set("phone")} maxLength={30} /></label>
        <label><span className="label">ClubGG ID (optional)</span><input className="input" value={f.clubgg} onChange={set("clubgg")} maxLength={40} /></label>
      </>}
      <label><span className="label">Email</span><input className="input" type="email" autoComplete="username" value={f.email} onChange={set("email")} required /></label>
      <label><span className="label">Password</span><input className="input" type="password" autoComplete={mode === "in" ? "current-password" : "new-password"} value={f.pw} onChange={set("pw")} required /></label>
      {err && <p role="alert" className="text-red-600 dark:text-red-400 text-xs">{err}</p>}
      {info && <p role="status" className="text-xs text-mute">{info}</p>}
      <button className="btn btn-primary justify-center" disabled={busy}>{busy ? "Please wait…" : mode === "in" ? "Sign in" : "Request account"}</button>
      {mode === "up" && <p className="text-xs text-mute">New accounts must be approved by our team before you can sign in.</p>}
    </form></>);
}
