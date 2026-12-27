"use client";
/**
 * Where a sign-in code went, while this tab waits for it (WCW-252): looking it up in the mail app can reload the page,
 * and that asked for the name and the email again. Gone with the tab, once signed in, or when the code is too old.
 */
const KEY = "wcw-code-sent";
const WORKS_MS = 3_600_000;
export type CodeSent = { to: string; mode: "signup" | "signin" };

export function noteCodeSent(sent: CodeSent | null): void {
  try {
    if (sent) sessionStorage.setItem(KEY, JSON.stringify({ ...sent, at: Date.now() }));
    else sessionStorage.removeItem(KEY);
  } catch { /* blocked storage: a reload starts over, as before */ }
}

export function codeSent(now = Date.now()): CodeSent | null {
  try {
    const x = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
    const ok = x && typeof x.to === "string" && (x.mode === "signup" || x.mode === "signin") && typeof x.at === "number" && now - x.at < WORKS_MS;
    return ok ? { to: x.to, mode: x.mode } : null;
  } catch { return null; }
}
