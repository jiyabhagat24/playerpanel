"use client";
import { useEffect, useState } from "react";
import { PROOF_BUCKET, supabase } from "@/lib/supabase";

/** Proofs are stored as a private-bucket path in live mode (data URL in demo mode). */
export function useProofUrl(path: string | null, bucket: string = PROOF_BUCKET) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let off = false;
    if (!path) { setUrl(null); return; }
    if (path.startsWith("data:") || !supabase) { setUrl(path); return; }
    // Screenshots queued from chat live in the chat-images bucket and are stored as "chat-images/<path>".
    const chat = path.startsWith("chat-images/");
    supabase.storage.from(chat ? "chat-images" : bucket).createSignedUrl(chat ? path.slice(12) : path, 600).then(({ data }) => { if (!off) setUrl(data?.signedUrl ?? null); });
    return () => { off = true; };
  }, [path, bucket]);
  return url;
}
