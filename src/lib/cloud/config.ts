/**
 * Cloud (Supabase) configuration. The app stays local-only unless BOTH public
 * build variables are set: NEXT_PUBLIC_SUPABASE_URL and
 * NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. The publishable key is designed to be
 * public; data access is enforced by row-level security in the database.
 * Never put a secret or service-role key in a NEXT_PUBLIC_ variable.
 * No framework imports: unit-tested in config.test.ts.
 */
export interface CloudConfig {
  url: string;
  key: string;
}

export function parseCloudConfig(url?: string, key?: string): CloudConfig | null {
  const u = url?.trim();
  const k = key?.trim();
  if (!u || !k) return null;
  let parsed: URL;
  try {
    parsed = new URL(u);
  } catch {
    return null;
  }
  const local = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  if (parsed.protocol !== "https:" && !(local && parsed.protocol === "http:")) return null;
  // Refuse secret keys: they bypass row-level security and must never reach a browser.
  if (/^sb_secret_/.test(k)) return null;
  if (/^eyJ/.test(k) && legacyKeyRole(k) !== "anon") return null;
  return { url: parsed.origin, key: k };
}

/** Lower-cased, trimmed email, or null when it is clearly not an address. */
export function normalizeEmail(raw: string): string | null {
  const e = raw.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 254 ? e : null;
}

/**
 * Length of the emailed sign-in code. Must match Supabase Auth > Email > "Email OTP
 * Length" on the live project, which is 8 (seen in a real sign-in email 2026-12-15).
 * The code input auto-submits only at this length; shorter codes (6–10) still work
 * with the button, so changing the Supabase setting never locks people out.
 */
export const CODE_LENGTH = 8;

/** Sign-in codes are 6–10 digits. Spaces are ignored. */
export function normalizeCode(raw: string): string | null {
  const c = raw.replace(/\s+/g, "");
  return /^\d{6,10}$/.test(c) ? c : null;
}

/** Role claim of a legacy JWT API key ("anon" is the only one safe in a browser). */
export function legacyKeyRole(jwt: string): string | null {
  try {
    const part = jwt.split(".")[1];
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=");
    const json = typeof atob === "function" ? atob(b64) : Buffer.from(b64, "base64").toString("binary");
    const role = JSON.parse(json)?.role;
    return typeof role === "string" ? role : null;
  } catch {
    return null;
  }
}
