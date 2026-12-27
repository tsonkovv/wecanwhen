/** Device store for links this phone shared on /t (WCW-157). Never leaves the device. */
import { entryOf, linkKey, markAnswered, readSent, rememberSent, sameLink, prune, statusOf, type LinkStatus, type SentLink, type Went } from "@/lib/domain/togetherSent";
import { decodeTogether, isOver, type Together } from "@/lib/domain/together";
import { lastAhead, nightDay } from "@/lib/together";

const KEY = "wcw-together-sent";
const MADE_KEY = "wcw-together-made";

export function loadSent(): SentLink[] {
  try {
    return prune(readSent(localStorage.getItem(KEY)), nightDay(Date.now()));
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
export const noteCorrected = (from: Together, to: Together) => save(sameLink(loadSent(), from, to));
/** "Stop reminding me" means every link: the card of the next one can read word for word the same (WCW-251). */
export const forgetAllSent = () => save([]);
/** Whether this very link, or a version of it, went out from this phone. */
export const sentHere = (t: Together) => !!entryOf(loadSent(), t);
/** The card on /t, by the times that are in the links and this phone's clock (WCW-251). */
export const sentStatus = (list: SentLink[], now: number): LinkStatus | null =>
  statusOf(list, now, nightDay(now), (s) => { const t = decodeTogether(s.code); return t ? lastAhead(t, now) : s.until; });

/**
 * Links, answers and changed times made on this phone, by the link that holds them, and how that link went back once
 * it did. Until then nobody else can see them; on any other phone, and for any other link, that isn't so (WCW-251).
 */
export interface Made {
  code: string;
  went?: Went;
  /** how many of its ideas came along from the link before it */
  came?: number;
  /** the links it was made from, the last one first: any of them leads to it while it hasn't gone back (WCW-253) */
  from?: string[];
}
const loadMade = (): Made[] => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(MADE_KEY) ?? "[]");
    return (Array.isArray(v) ? v as Made[] : []).filter((m) => { const t = typeof m?.code === "string" ? decodeTogether(m.code) : null; return !!t && !isOver(t, nightDay(Date.now())); });
  } catch {
    return [];
  }
};
const saveMade = (list: Made[]) => {
  try {
    if (list.length) localStorage.setItem(MADE_KEY, JSON.stringify(list.slice(0, 5)));
    else localStorage.removeItem(MADE_KEY);
  } catch {}
};
export const madeHere = (code: string): Made | null => loadMade().find((m) => m.code === code) ?? null;
/** `before`: the link it was made from, which it takes the place of. */
export function noteMade(code: string, before: string, came?: number) {
  const list = loadMade(), from = before ? [before, ...(list.find((m) => m.code === before)?.from ?? [])].slice(0, 6) : [];
  saveMade([{ code, ...(came === undefined ? {} : { came }), ...(from.length ? { from } : {}) }, ...list.filter((m) => m.code !== code && m.code !== before)]);
}
export const noteWent = (code: string, how: Went) => saveMade(loadMade().map((m) => (m.code === code ? { ...m, went: how } : m)));

/**
 * The answer, or the changed times, made here from this very link that haven't gone back: its code (WCW-253). A newer
 * link of the same person is one of its own, with what is new in it. When a later answer holds everybody who is in
 * this one, that one counts, and once it went there is nothing left to send.
 */
export function waitingAnswer(code: string): string {
  const list = loadMade();
  if (list.some((m) => m.code === code)) return "";
  const at = list.findIndex((m) => !m.went && m.from?.includes(code) && decodeTogether(m.code)!.people.length > 1);
  if (at < 0) return "";
  const t = decodeTogether(list[at].code)!, key = linkKey(t);
  const later = list.slice(0, at).find((m) => {
    const x = decodeTogether(m.code)!;
    return linkKey(x) === key && t.people.every((p) => x.people.some((q) => q.name.toLowerCase() === p.name.toLowerCase()));
  });
  return later ? (later.went ? "" : later.code) : list[at].code;
}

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
    localStorage.removeItem(MADE_KEY);
  } catch {}
}
