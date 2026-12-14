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

/** Sign-in codes are 6–10 digits (Supabase default is 6). Spaces are ignored. */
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
