/** Device store for invites this phone handed to a share sheet (WCW-257). Never leaves the device. */
import { useSyncExternalStore } from "react";
import { readInvitesSent, type InvitesSent } from "./domain/invitesSent";

const KEY = "wcw-invites-sent";
const NONE: InvitesSent = {};
const listeners = new Set<() => void>();
let kept: { raw: string | null; hour: number; sent: InvitesSent } | null = null;

const read = (): InvitesSent => {
  let raw: string | null = null;
  try { raw = localStorage.getItem(KEY); } catch {}
  // The same object while nothing changed; looked at again each hour, for a link that has run out.
  const hour = Math.floor(Date.now() / 3_600_000);
  if (!kept || kept.raw !== raw || kept.hour !== hour) kept = { raw, hour, sent: readInvitesSent(raw, Date.now()) };
  return kept.sent;
};

export function noteInviteSent(memberId: string) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...read(), [memberId]: Date.now() })); } catch {}
  listeners.forEach((f) => f());
}

/** With the account's data, when it leaves this phone. */
export function forgetInvitesSent() {
  try { localStorage.removeItem(KEY); } catch {}
  listeners.forEach((f) => f());
}

const subscribe = (f: () => void) => {
  listeners.add(f);
  window.addEventListener("storage", f);
  return () => { listeners.delete(f); window.removeEventListener("storage", f); };
};
/** Member id to the time their invite went out, while it still works. */
export const useInvitesSent = (): InvitesSent => useSyncExternalStore(subscribe, read, () => NONE);
