"use client";
/** Account session for the cloud backend. Local data is never touched here. */
import { useSyncExternalStore } from "react";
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
  if (code === "over_email_send_rate_limit" || /rate limit|too many|security purposes/i.test(message)) return tr("Too many attempts. Please wait a minute and try again.");
  if (/expired|invalid/i.test(message)) return tr("That code is wrong or has expired. Request a new one.");
  return tr("Something went wrong. Check your connection and try again.");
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
