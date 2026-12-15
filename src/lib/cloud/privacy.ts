"use client";
/**
 * Account privacy rights (WCW-013, decision WCW-D33): download everything the
 * account can see, hand a shared space to someone else, delete the account.
 * The server functions live in supabase/migrations/20261213190000_account_privacy.sql.
 */
import { ME, type State } from "../store";
import { cloud } from "./client";
import { deleteMyPhotoFiles, exportMyPhotos, forgetPhotos } from "./dayPhotos";

export class PrivacyError extends Error {}

export interface Handover { spaceId: string; spaceName: string; candidates: { id: string; name: string }[] }

/**
 * Shared spaces I own where someone else has joined with an account.
 * The server refuses account deletion while any exist (WCW-D33), so the UI
 * offers to hand each one over first. Mirrors the check in delete_my_account().
 */
export function spacesToHandOver(s: State): Handover[] {
  return s.spaces
    .filter((sp) => sp.owner === ME && sp.kind !== "personal")
    .map((sp) => ({
      spaceId: sp.id,
      spaceName: sp.name,
      candidates: sp.members.filter((m) => m.id !== ME && m.account).map((m) => ({ id: m.id, name: m.name })),
    }))
    .filter((h) => h.candidates.length > 0);
}

/** Server and network errors in words a person can act on. Exported for tests. */
export function privacyMessage(e: { message?: string; code?: string } | null | undefined): string {
  const msg = e?.message ?? "";
  // Our own SQL exceptions (P0001) are already written for people.
  if (e?.code === "P0001" && msg) return msg;
  if (e?.code === "28000" || /JWT|not authenticated|sign in first/i.test(msg)) return "Your sign-in has expired. Sign in again and retry.";
  if (/fetch|network|Failed to fetch|Load failed/i.test(msg)) return "You seem to be offline. Connect and try again.";
  return "Something went wrong. Try again in a moment.";
}

async function client() {
  const c = await cloud()?.catch(() => null);
  if (!c) throw new PrivacyError("Accounts are not available right now. Check your connection.");
  return c;
}

async function call<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const c = await client();
  let res;
  try {
    res = await c.rpc(fn, args);
  } catch (e) {
    throw new PrivacyError(privacyMessage(e instanceof Error ? { message: e.message } : null));
  }
  if (res.error) throw new PrivacyError(privacyMessage(res.error));
  return res.data as T;
}

/** File name for the account export, e.g. wecanwhen-account-2026-12-14.json. */
export const exportFileName = (d = new Date()) => `wecanwhen-account-${d.toISOString().slice(0, 10)}.json`;

/** Downloads everything this account can see, as JSON (GDPR access and portability). */
export async function downloadAccountData(): Promise<void> {
  const data = await call<Record<string, unknown>>("export_my_data");
  // Photo of the day (WCW-061): rows plus the files themselves, so the export is complete.
  try {
    Object.assign(data, await exportMyPhotos(await client()));
  } catch (e) {
    throw new PrivacyError(privacyMessage(e instanceof Error ? { message: e.message } : (e as { message?: string; code?: string })));
  }
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = exportFileName();
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Makes `memberId` (someone with an account) the owner; I stay in the space as an admin. */
export async function handOverSpace(spaceId: string, memberId: string): Promise<void> {
  await call<void>("transfer_ownership", { p_space: spaceId, p_member: memberId });
}

/**
 * Deletes the account on the server. The caller then clears this device
 * (see AccountPrivacy): the account no longer exists, so nothing can upload.
 */
export async function deleteAccount(): Promise<void> {
  // Photo files first, while this account may still delete them; rows go with the account,
  // and the daily sweep removes any file left behind.
  try { await deleteMyPhotoFiles(await client()); } catch { /* the sweep covers it */ }
  await call<void>("delete_my_account");
  forgetPhotos();
}
