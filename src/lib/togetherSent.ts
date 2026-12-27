/** Device store for links this phone shared on /t (WCW-157). Never leaves the device. */
import { entryOf, linkKey, markAnswered, readSent, rememberSent, sameLink, prune, statusOf, type LinkStatus, type SentLink, type Went } from "./domain/togetherSent";
import { daysOf, decodeTogether, encodeTogether, isOver, marksOf, withIdeas, withMarks, type Together } from "./domain/together";
import { lastAhead, nightDay } from "./together";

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
export function noteOpened(t: Together, code: string) {
  save(markAnswered(loadSent(), t, code, Date.now()));
  cameBack(t, code);
}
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
  /** the name this phone's owner has in it, which may not be the one the phone knows by now (WCW-253) */
  me?: string;
  /** no link with that name in it has gone out yet, so it can still be put right */
  isNew?: true;
  /** made by one of the others, out of an answer from this phone: the last version that was opened here (WCW-252) */
  theirs?: true;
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
export function noteMade(code: string, before: string, more: Pick<Made, "came" | "me" | "isNew"> = {}) {
  const list = loadMade(), was = list.find((m) => m.code === before);
  // The links it leads on from. The oldest is the one that stands in the chat.
  const from = [...new Set(before ? [before, ...(was?.from ?? [])] : [])].filter((c) => c !== code);
  if (from.length > 6) from.splice(5, from.length - 6);
  const own = { ...(was?.me ? { me: was.me } : {}), ...(was?.isNew ? { isNew: was.isNew } : {}) };
  saveMade([{ code, ...own, ...more, ...(from.length ? { from } : {}) }, ...list.filter((m) => m.code !== code && m !== was).map((m) => without(m, code))]);
}
/** Times changed there and back again make a link that was there before: it is the newest now, so nothing leads away from it. */
const without = (m: Made, code: string): Made => (m.from?.includes(code) ? { ...m, from: m.from.filter((c) => c !== code) } : m);
/**
 * Somebody else's version of what was answered here, with everybody in it and one's own times as they are: from now on
 * the links before it lead to it. They led to the first answer, and keeping that brought back times taken out since (WCW-252).
 * Another version from them isn't one of those links: which of the two is newer, nothing in them says, so each opens as it is.
 * It belongs to the answer to that same link. To an answer to another one only once that went back: before, nobody can
 * have built on it, and it would be lost (WCW-254).
 */
function cameBack(t: Together, code: string) {
  const list = loadMade(), days = daysOf(t).join();
  if (list.some((m) => m.code === code || m.from?.includes(code))) return;
  const inIt = list.filter((m) => {
    const x = decodeTogether(m.code)!, mine = x.people.filter((p) => m.me && same(p.name, m.me));
    return x.people.length > 1 && mine.length > 0 && daysOf(x).join() === days && holds(t, x, mine) && x.people.every((p) => t.people.some((q) => same(q.name, p.name)));
  });
  const was = inIt.find((m) => linkKey(decodeTogether(m.code)!) === linkKey(t)) ?? inIt.find((m) => m.went);
  if (!was) return;
  const from = [...(was.theirs ? [] : [was.code]), ...(was.from ?? [])];
  // It holds the answer from here, so that one arrived, however it went.
  saveMade([{ code, me: was.me, went: "shared", theirs: true, from }, ...list.filter((m) => m !== was).map((m) => without(m, code))]);
}
export const noteWent = (code: string, how: Went) => saveMade(loadMade().map((m) => {
  if (m.code !== code) return m;
  const { isNew: _known, ...rest } = m;
  void _known;
  return { ...rest, went: how };
}));

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
/** Nothing in `t` is new to `x`: its ideas are there, and everybody (`people`) with the same times and votes. */
function holds(x: Together, t: Together, people = t.people): boolean {
  const at = (t.ideas ?? []).map((idea) => (x.ideas ?? []).indexOf(idea));
  return !at.includes(-1) && people.every((p) => x.people.some((q) => same(q.name, p.name) && q.free.join() === p.free.join() && at.every((k, i) => !!q.votes?.[k] === !!p.votes?.[i])));
}
/** A later answer made here that holds everybody who is in this one. Whoever put their own name right in the meantime is the same person. */
function laterThan(list: Made[], m: Made): Made | undefined {
  const t = decodeTogether(m.code)!, key = linkKey(t);
  return list.slice(0, list.findIndex((x) => x.code === m.code)).find((x) => {
    const y = decodeTogether(x.code)!;
    return linkKey(y) === key && t.people.every((p) => (m.me && x.me && same(p.name, m.me)) || y.people.some((q) => same(q.name, p.name)));
  });
}
/**
 * The answer, or the changed times, made here that haven't gone back, for the link they were made from or one that
 * says nothing they don't hold: its code (WCW-253). A newer link of the same person shows what is new in it. When a
 * later answer holds everybody who is in this one, that one counts, and once it went there is nothing left to send.
 */
export function waitingAnswer(code: string): string {
  const list = loadMade(), link = decodeTogether(code);
  if (!link || list.some((m) => m.code === code)) return "";
  const waits = list.find((m) => {
    const t = decodeTogether(m.code)!;
    return !m.went && t.people.length > 1 && (m.from?.includes(code) || (t.people.length > link.people.length && linkKey(t) === linkKey(link) && holds(t, link)));
  });
  if (!waits) return "";
  const later = laterThan(list, waits);
  return later ? (later.went ? "" : later.code) : waits.code;
}
/**
 * What became of a link that is opened again: what is still waiting here to go back, else the answer that went, else
 * what came back to it on the phone it was sent from, or what became of it since. The first link asked the same questions
 * a second time, and told its sender to send it (WCW-252). Never when it says anything the later one doesn't; its sender
 * may have changed their own times since.
 */
export function knownSince(code: string): string | null {
  const t = decodeTogether(code), waiting = waitingAnswer(code);
  if (!t || waiting) return waiting || null;
  const sent = entryOf(loadSent(), t), made = loadMade();
  const keys = new Set([linkKey(t), ...(sent ? [sent.key, ...(sent.also ?? [])] : [])]);
  const known = [...made.filter((m) => !m.went && !laterThan(made, m)), ...(sent ? [sent] : []), ...made.filter((m) => m.went)].flatMap((m) => {
    const k = decodeTogether(m.code);
    if (!k || m.code === code) return [];
    const after = "from" in m && m.from!.includes(code) && k.people.length > 1;
    return after || (k.people.length > t.people.length && keys.has(linkKey(k)) && holds(k, t, t.people.slice(1))) ? [{ code: m.code, n: k.people.length }] : [];
  });
  return known.sort((a, b) => b.n - a.n)[0]?.code ?? null;
}
/**
 * An answer to a link whose times were changed here since (WCW-252): the same answer with the sender's newest times,
 * ideas and votes in it, as one that hasn't gone back. It named times they had taken out as the best bet.
 * Day by day: a link corrected on a later day, or for other days, begins with another one (WCW-254).
 */
export function withMyNewest(code: string): string | null {
  const t = decodeTogether(code);
  if (!t || t.people.length < 2) return null;
  const key = linkKey(t), days = daysOf(t);
  for (const m of loadMade()) {
    const now = decodeTogether(m.code)!, me = now.people[0];
    // Whose link it is: made here on one's own, or known by name.
    if (now.people.length > 1 && !(m.me && same(m.me, me.name))) continue;
    // Every version from the one that was answered to the newest, the oldest first.
    const line = [...(m.from ?? [])].reverse().concat(m.code).flatMap((c) => decodeTogether(c) ?? []), answered = line.findIndex((x) => linkKey(x) === key);
    if (answered < 0) continue;
    if (linkKey(now) === key || t.people.slice(1).some((p) => same(p.name, me.name))) return null;
    if (!line.slice(answered + 1).some((x) => daysOf(x).some((d) => days.includes(d)))) continue;
    // What a version said about the days that a newer one doesn't ask about still holds.
    const free = marksOf(line.slice(answered).reduce((marks, x) => withMarks(marks, daysOf(x), x.people[0].free), {} as Parameters<typeof marksOf>[0]), days);
    const vote = (idea: string) => !!me.votes?.[(now.ideas ?? []).findIndex((x) => same(x, idea))];
    const all = withIdeas(t, (now.ideas ?? []).filter(vote));
    const next = { ...all, people: [{ name: me.name, free, ...(all.ideas ? { votes: all.ideas.map(vote) } : {}) }, ...all.people.slice(1)] };
    const c = encodeTogether(next);
    if (c === code) return null;
    noteCorrected(t, next);
    noteMade(c, code, { me: me.name });
    return c;
  }
  return null;
}

/** The links that went into a space on this phone, by space, the newest first and the versions before each after it (WCW-252). */
const KEPT_KEY = "wcw-together-kept";
const loadKept = (): Record<string, string[]> => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEPT_KEY) ?? "{}");
    const live = (c: unknown) => { const t = typeof c === "string" ? decodeTogether(c) : null; return !!t && !isOver(t, nightDay(Date.now())); };
    return Object.fromEntries(Object.entries(v && typeof v === "object" ? v : {}).map(([id, l]) => [id, Array.isArray(l) ? l.filter(live) : []] as const).filter(([, l]) => l.length));
  } catch {
    return {};
  }
};
export function noteKept(spaceId: string, code: string) {
  const all = loadKept();
  const list = [...new Set([code, ...(madeHere(code)?.from ?? []), ...(all[spaceId] ?? [])])].slice(0, 12);
  try {
    localStorage.setItem(KEPT_KEY, JSON.stringify({ ...all, [spaceId]: list }));
  } catch {}
}
/** "Alex" is "Alex Novak", and "Jiri" is "Jiří". */
export const firstName = (name: string) => name.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").split(/\s+/)[0];
/**
 * Whether the links in this space that still run were kept by whoever is `me` in `t`: under that name, or as a version
 * before this one, with the name put right since. Null when none runs any more, or none went into it (WCW-254).
 */
export function keptBy(spaceId: string, t: Together, me: string): boolean | null {
  const others = t.people.map((p) => p.name).filter((n) => n !== me), from = madeHere(encodeTogether(t))?.from ?? [];
  const mine = (loadKept()[spaceId] ?? []).flatMap((code) => {
    // Not only "me": somebody else in it may have left the space, or have another name by now.
    const rest = decodeTogether(code)!.people.filter((q) => !others.some((n) => same(n.trim(), q.name.trim())));
    return rest.length ? [from.includes(code) || rest.some((q) => firstName(q.name) === firstName(me))] : [];
  });
  return mine.length ? mine.includes(true) : null;
}
/** Whether this space already has a later version of these days: that one stays. */
export function keptLater(spaceId: string, code: string): boolean {
  const list = loadKept()[spaceId] ?? [], at = list.indexOf(code), t = decodeTogether(code);
  if (at < 1 || !t) return false;
  const days = new Set(daysOf(t)), after = list.slice(0, at).find((c) => daysOf(decodeTogether(c)!).some((d) => days.has(d)));
  return !!after && !madeHere(code)?.from?.includes(after);
}

const FRESH_KEY = "wcw-together-fresh";
/** The link that was made last in this tab, and what was known of the same times before: they may go to a second person. */
export function noteFresh(code: string) {
  try { sessionStorage.setItem(FRESH_KEY, JSON.stringify([code, knownSince(code)])); } catch {}
}
/** Whether it is that one and nothing came of it since, also after the preview's page or a reload (WCW-254). */
export function isFresh(code: string): boolean {
  try { return sessionStorage.getItem(FRESH_KEY) === JSON.stringify([code, knownSince(code)]); } catch { return false; }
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
    localStorage.removeItem(KEPT_KEY);
  } catch {}
}
