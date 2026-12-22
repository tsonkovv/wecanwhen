"use client";
/** Account session for the cloud backend. Local data is never touched here. */
import { useEffect, useState, useSyncExternalStore } from "react";
import type { Session } from "@supabase/supabase-js";
import { cloud } from "./client";
import { tr } from "../i18n";
import { normalizeCode, normalizeEmail } from "./config";
import { forgetPhotos } from "./dayPhotos";

type AuthState = { ready: boolean; session: Session | null };
let snapshot: AuthState = { ready: false, session: null };
const listeners = new Set<() => void>();
let started = false;

function emit(next: AuthState) {
  snapshot = next;
  listeners.forEach((l) => l());
}

function start() {
  if (started) return;
  started = true;
  const pending = cloud();
  if (!pending) return emit({ ready: true, session: null });
  pending
    .then(async (c) => {
      c.auth.onAuthStateChange((_event, session) => emit({ ready: true, session }));
      const { data } = await c.auth.getSession();
      emit({ ready: true, session: data.session });
    })
    .catch(() => emit({ ready: true, session: null }));
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  start();
  return () => listeners.delete(cb);
}

const SERVER: AuthState = { ready: false, session: null };

export function useAccount(): AuthState {
  return useSyncExternalStore(subscribe, () => snapshot, () => SERVER);
}

export class AuthError extends Error {}

/** Maps Supabase Auth errors to plain messages. Exported for tests. */
export function friendly(message: string, code?: string): string {
  if (code === "email_address_invalid" || /email address .*invalid|invalid email/i.test(message)) return tr("Check the email address and try again.");
  // Two email limits share one error code (WCW-208): one address asked again too soon ("…after 37 seconds"),
  // or the whole app's hourly email limit, where waiting a minute doesn't help.
  if (/after \d+ seconds?/i.test(message)) return tr("We just sent you a code. Wait a minute before asking for another.");
  if (/email rate limit/i.test(message)) return tr("We can’t send more codes right now. Please try again in an hour.");
  if (code === "over_email_send_rate_limit" || /rate limit|too many|security purposes/i.test(message)) return tr("Too many attempts. Please wait a minute and try again.");
  if (/expired|invalid/i.test(message)) return tr("That code is wrong or has expired. Request a new one.");
  return tr("Something went wrong. Check your connection and try again.");
}

/** Supabase sends one address a code at most once a minute; the resend button waits as long. */
export const RESEND_WAIT_MS = 60_000;
const lastSent = new Map<string, number>();

/** Whole seconds until this address can get another code, 0 when it can. Exported for tests. */
export function resendWait(email: string | null, now = Date.now()): number {
  const at = email ? lastSent.get(email) : undefined;
  return at === undefined ? 0 : Math.min(RESEND_WAIT_MS / 1000, Math.max(0, Math.ceil((at + RESEND_WAIT_MS - now) / 1000)));
}

/** resendWait, counting down on screen. */
export function useResendWait(email: string | null): number {
  const [, tick] = useState(0);
  const wait = resendWait(email);
  const waiting = wait > 0;
  useEffect(() => {
    if (!waiting) return;
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [waiting]);
  return wait;
}

/**
 * `displayName` is stored only when the code creates a new account (Supabase
 * applies sign-up metadata on creation; private.handle_new_user names the
 * profile and personal space from it). Existing accounts keep their name.
 */
export async function sendCode(rawEmail: string, displayName?: string): Promise<string> {
  const c = await cloud()?.catch(() => null);
  if (!c) throw new AuthError(tr("Accounts are not available right now. Check your connection."));
  const email = normalizeEmail(rawEmail);
  if (!email) throw new AuthError(tr("Enter a valid email address."));
  const { error } = await c.auth.signInWithOtp({ email, options: { shouldCreateUser: true, ...(displayName?.trim() ? { data: { display_name: displayName.trim().slice(0, 60) } } : {}) } });
  if (error) throw new AuthError(friendly(error.message, error.code));
  lastSent.set(email, Date.now());
  return email;
}

export async function verifyCode(email: string, rawCode: string): Promise<void> {
  const c = await cloud()?.catch(() => null);
  if (!c) throw new AuthError(tr("Accounts are not available right now. Check your connection."));
  const token = normalizeCode(rawCode);
  if (!token) throw new AuthError(tr("Enter the code from the email."));
  const { error } = await c.auth.verifyOtp({ email, token, type: "email" });
  if (error) throw new AuthError(friendly(error.message, error.code));
}

/** Signs out on this device only; data saved on the device stays. */
export async function signOut(): Promise<void> {
  const c = await cloud();
  await c?.auth.signOut({ scope: "local" });
  forgetPhotos(); // shared photos are never kept on a signed-out device
}
