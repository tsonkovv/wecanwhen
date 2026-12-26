/** Device store for links this phone shared on /t (WCW-157). Never leaves the device. */
import { markAnswered, readSent, rememberSent, forget, prune, type SentLink, type Went } from "@/lib/domain/togetherSent";
import type { Together } from "@/lib/domain/together";
import { todayISO } from "@/lib/dates";

const KEY = "wcw-together-sent";

export function loadSent(): SentLink[] {
  try {
    return prune(readSent(localStorage.getItem(KEY)), todayISO());
  } catch {
    return [];
  }
}
function save(list: SentLink[]) {
  try {
    if (list.length) localStorage.setItem(KEY, JSON.stringify(list));
    else localStorage.removeItem(KEY);
  } catch {}
}
export const noteSent = (t: Together, code: string, how: Went) => save(rememberSent(loadSent(), t, code, Date.now(), how));
export const noteOpened = (t: Together, code: string) => save(markAnswered(loadSent(), t, code, Date.now()));
export const forgetSent = (key: string) => save(forget(loadSent(), key));

/**
 * Forgets everything Free Together keeps on this phone: the name you answer with
 * (shared with guest voting) and the links you sent. Part of "delete all data on
 * this device" and account deletion (funnel brief 2026-12-19: the /t name survived it).
 */
export function forgetTogether(): void {
  try {
    localStorage.removeItem(KEY);
    localStorage.removeItem("wcw-together-name");
    localStorage.removeItem("wcw-together-drafts");
  } catch {}
}
