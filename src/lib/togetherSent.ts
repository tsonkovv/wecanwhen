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
export interface Made { code: string; went?: Went; /** how many of its ideas came along from the link before it */ came?: number }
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
export const noteMade = (code: string, before: string, came?: number) => saveMade([{ code, ...(came === undefined ? {} : { came }) }, ...loadMade().filter((m) => m.code !== code && m.code !== before)]);
export const noteWent = (code: string, how: Went) => saveMade(loadMade().map((m) => (m.code === code ? { ...m, went: how } : m)));

/**
 * What became of a link that is opened again: the one with the answer given on this phone, or with the one that came
 * back to it. The first link asked the same questions a second time, and told its sender to send it (WCW-252).
 * Only when it holds everything this one does, and somebody more. What nobody else has yet goes first.
 */
export function knownSince(t: Together): string | null {
  const sent = entryOf(loadSent(), t), made = loadMade();
  const same = new Set([linkKey(t), ...(sent ? [sent.key, ...(sent.also ?? [])] : [])]);
  const has = (all: Together["people"], p: Together["people"][number]) => all.some((q) => q.name.toLowerCase() === p.name.toLowerCase() && q.free.join() === p.free.join());
  const known = [...made.filter((m) => !m.went), ...(sent ? [sent] : []), ...made.filter((m) => m.went)].flatMap(({ code }) => {
    const k = decodeTogether(code);
    return k && k.people.length > t.people.length && same.has(linkKey(k)) && t.people.slice(1).every((p) => has(k.people, p)) ? [{ code, n: k.people.length }] : [];
  });
  return known.sort((a, b) => b.n - a.n)[0]?.code ?? null;
}

const SEEN_KEY = "wcw-together-seen";
/** True the first time this tab opens this link: a reload isn't one more person who looked at it (WCW-252). Gone with the tab. */
export function firstLook(t: Together): boolean {
  try {
    const key = linkKey(t), seen: unknown = JSON.parse(sessionStorage.getItem(SEEN_KEY) ?? "[]"), list = Array.isArray(seen) ? seen : [];
    if (list.includes(key)) return false;
    sessionStorage.setItem(SEEN_KEY, JSON.stringify([key, ...list].slice(0, 5)));
  } catch {}
  return true;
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
