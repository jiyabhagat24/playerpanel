import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
const OCR_URL = "https://ai.api.nvidia.com/v1/cv/nvidia/nemotron-ocr-v2";

/** Staff-only. Forwards a (small) screenshot to NVIDIA OCR using a server-side key and returns the text lines. */
export async function POST(req: NextRequest) {
  const key = process.env.NVIDIA_API_KEY;
  if (!key) return NextResponse.json({ error: "Automatic reading is not set up (NVIDIA_API_KEY is missing)." }, { status: 501 });

  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { global: { headers: { Authorization: `Bearer ${token}` } } });
  const { data: u } = await sb.auth.getUser(token);
  if (!u.user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  // RLS only returns an admins row to active staff, so a player or stranger gets nothing here.
  const { data: staff } = await sb.from("admins").select("id").eq("auth_user_id", u.user.id).eq("status", "active").maybeSingle();
  if (!staff) return NextResponse.json({ error: "Staff only." }, { status: 403 });

  const { image } = (await req.json().catch(() => ({}))) as { image?: string };
  if (typeof image !== "string" || !/^data:image\/(png|jpeg);base64,/.test(image) || image.length >= 180000)
    return NextResponse.json({ error: "Send a PNG or JPEG data URL under 180,000 characters." }, { status: 400 });

  const r = await fetch(OCR_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ input: [{ type: "image_url", url: image }] }),
  });
  const raw = await r.text();
  if (!r.ok) return NextResponse.json({ error: `The OCR service returned ${r.status}.`, detail: raw.slice(0, 300) }, { status: 502 });

  // The response shape isn't documented on the model page, so collect any "text"/"ocr_txts" strings wherever they sit.
  const lines: string[] = [];
  const walk = (v: unknown, k = ""): void => {
    if (typeof v === "string") { if (k === "text" || k === "ocr_txts" || k === "txt") lines.push(v); }
    else if (Array.isArray(v)) v.forEach((x) => walk(x, k));
    else if (v && typeof v === "object") for (const [kk, x] of Object.entries(v)) walk(x, kk);
  };
  try { walk(JSON.parse(raw)); } catch { return NextResponse.json({ error: "The OCR service sent an unreadable reply.", detail: raw.slice(0, 300) }, { status: 502 }); }
  if (!lines.length) return NextResponse.json({ error: "No text found in the OCR reply.", detail: raw.slice(0, 300) }, { status: 502 });
  return NextResponse.json({ lines });
}
