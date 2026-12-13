"use client";
/**
 * Supabase client (browser only). The URL and publishable key are public by
 * design: data is protected by row-level security in the database
 * (supabase/migrations, tested by supabase/tests/rls_test.sql).
 * Never put a service-role or secret key in this app.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://edfmfuavmqmrdsjeqjsu.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "sb_publishable_i5IAp9H1K2azeDQd5d9xHg_S-xnNpMK";

let client: SupabaseClient | null = null;

export function supabase(): SupabaseClient {
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: "wcw-auth" },
    });
  }
  return client;
}

/** Friendly messages for the auth errors people actually hit, per step. */
export function authErrorMessage(e: unknown, step: "email" | "code" = "email"): string {
  const err = e as { code?: string; status?: number; message?: string } | null;
  const code = err?.code ?? "";
  if (typeof navigator !== "undefined" && navigator.onLine === false) return "You're offline. Connect to sign in.";
  if (code === "email_address_invalid" || code === "validation_failed") return "Please check the email address.";
  if (code === "email_address_not_authorized") return "Sign-in emails can't be sent to this address yet (the app is in early testing).";
  if (code === "over_email_send_rate_limit" || code === "over_request_rate_limit" || err?.status === 429)
    return "Too many sign-in emails were requested. Please try again in a little while.";
  if (code === "signup_disabled") return "New accounts are paused right now. Please try again later.";
  if (step === "code" && (code === "otp_expired" || code === "otp_disabled" || err?.status === 403 || err?.status === 400))
    return "That code didn't work or has expired. Check it, or ask for a new one.";
  return "Something went wrong signing in. Please try again.";
}
