"use client";
/**
 * Where a sign-in code went, while this tab waits for it (WCW-252): looking it up in the mail app can reload the page,
 * and that asked for the name and the email again, on every screen one can sign in on. Gone with the tab, once signed in, or when the code is too old.
 */
const KEY = "wcw-code-sent";
const WORKS_MS = 3_600_000;
export type CodeSent = { to: string; mode: "signup" | "signin"; /** given with the email on an invite: joining goes on with it */ name?: string };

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
    return ok ? { to: x.to, mode: x.mode, ...(typeof x.name === "string" ? { name: x.name } : {}) } : null;
  } catch { return null; }
}

/** Signing in was under way on a screen that has it behind a button: it opens there again. */
export const wasSigningIn = () => codeSent()?.mode === "signin";
