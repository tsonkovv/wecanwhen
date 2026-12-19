/** Device store for links this phone shared on /t (WCW-157). Never leaves the device. */
import { markAnswered, readSent, rememberSent, forget, prune, type SentLink } from "@/lib/domain/togetherSent";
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
export const noteSent = (t: Together, code: string) => save(rememberSent(loadSent(), t, code, Date.now()));
export const noteOpened = (t: Together) => save(markAnswered(loadSent(), t, Date.now()));
export const forgetSent = (key: string) => save(forget(loadSent(), key));
