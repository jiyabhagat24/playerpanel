import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** Null when env vars are absent: the app then runs in local demo mode. */
export const supabase: SupabaseClient | null = url && key ? createClient(url, key) : null;
export const PROOF_BUCKET = "payment-proofs";
