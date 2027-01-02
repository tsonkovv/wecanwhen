"use client";
/**
 * Browser Supabase client (lazy singleton). Returns null when cloud is not
 * configured, so the app keeps working exactly as before (local-only), and
 * the Supabase library is only downloaded when cloud is switched on.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { parseCloudConfig } from "./config";

// Static property access is required for Next.js to inline NEXT_PUBLIC_ values.
const config = parseCloudConfig(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);

export const cloudEnabled = config !== null;
/** Where supabase-js keeps the session on this device. */
export const AUTH_KEY = "wcw-auth";

let client: Promise<SupabaseClient> | null = null;

export function cloud(): Promise<SupabaseClient> | null {
  if (!config || typeof window === "undefined") return null;
  client ??= import("@supabase/supabase-js").then(({ createClient }) =>
    createClient(config.url, config.key, {
      auth: {
        storageKey: AUTH_KEY,
        persistSession: true,
        autoRefreshToken: true,
        // Sign-in uses a typed email code, not a link: links open in the
        // browser instead of the installed PWA on iOS, so codes work everywhere.
        detectSessionInUrl: false,
      },
    }),
  );
  return client;
}
