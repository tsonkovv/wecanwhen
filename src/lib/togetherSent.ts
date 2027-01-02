/** Device store for links this phone shared on /t (WCW-157). Never leaves the device. */
import { entryOf, linkKey, markAnswered, readSent, rememberSent, sameLink, prune, statusOf, type LinkStatus, type SentLink, type Went } from "./domain/togetherSent";
import { MAX_IDEAS, daysOf, decodeTogether, encodeTogether, isOver, joinTogether, marksOf, votesWith, withIdeas, withMarks, withPerson, type Person, type Together } from "./domain/together";
import { draftKey, type AnswerDraft } from "./domain/answerChips";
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
  /** several answers put together here (WCW-263): the link it began with, the one they made (`all`), and what this phone kept of either, with how many came after it. `known`: that one had been here before, as somebody's answer. Until it goes, the first can come back */
  apart?: { code: string; all: string; kept?: [Made, number][]; known?: true };
}
const loadMade = (): Made[] => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(MADE_KEY) ?? "[]");
    return (Array.isArray(v) ? v as Made[] : []).filter((m) => { const t = typeof m?.code === "string" ? decodeTogether(m.code) : null; return !!t && !isOver(t, nightDay(Date.now())); });
  } catch {
    return [];
  }
};
const saveMade = (all: Made[]) => {
  // Answers put together are counted by themselves: a group that answers one by one makes many, and pushed out the answer to somebody else (WCW-263).
  const room = { own: 5, joined: 7 };
  const list = all.filter((m) => room[m.apart ? "joined" : "own"]-- > 0);
  try {
    if (list.length) localStorage.setItem(MADE_KEY, JSON.stringify(list));
    else localStorage.removeItem(MADE_KEY);
  } catch {}
};
export const madeHere = (code: string): Made | null => loadMade().find((m) => m.code === code) ?? null;
/** The name this phone's owner has in this link: the one they answered the same person under, whatever they call themselves on a link of their own since (WCW-263). */
export const nameIn = (t: Together, code: string): string | null =>
  madeHere(code)?.me ?? loadMade().find((m) => m.me && draftKey(decodeTogether(m.code)!) === draftKey(t) && t.people.slice(1).some((p) => same(p.name, m.me!)))?.me ?? null;
/** `before`: the link it was made from, which it takes the place of. */
export function noteMade(code: string, before: string, more: Pick<Made, "came" | "me" | "isNew" | "apart"> = {}) {
  const list = loadMade(), was = list.find((m) => m.code === before);
  // The links it leads on from. The oldest is the one that stands in the chat.
  const from = [...new Set(before ? [before, ...(was?.from ?? [])] : [])].filter((c) => c !== code);
  if (from.length > 6) from.splice(5, from.length - 6);
  const own = { ...(was?.me ? { me: was.me } : {}), ...(was?.isNew ? { isNew: was.isNew } : {}), ...(was?.apart && !was.went ? { apart: was.apart } : {}) };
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
/** Who says what in a link, in one line. */
const said = (t: Together, p: Person) => JSON.stringify([p.name.toLowerCase(), p.free, (t.ideas ?? []).filter((_, i) => p.votes?.[i])]);
/** Nothing in `t` is new to `x`: its ideas are there, and everybody (`people`) with the same times and votes. `known`: `x` was made when `t` was here already. */
function holds(x: Together, t: Together, people = t.people, known = false): boolean {
  const at = (t.ideas ?? []).map((idea) => (x.ideas ?? []).indexOf(idea));
  // An idea nobody wants is nothing new, and one that no longer fitted then can't be there (WCW-263).
  if (!(known && (x.ideas?.length ?? 0) >= MAX_IDEAS) && at.some((k, i) => k < 0 && t.people.some((p) => p.votes?.[i]))) return false;
  return people.every((p) => x.people.some((q) => same(q.name, p.name) && q.free.join() === p.free.join() && at.every((k, i) => k < 0 || !!q.votes?.[k] === !!p.votes?.[i])));
}
/** A later answer made here, or one made out of such an answer, that holds everybody who is in this one. Whoever put their own name right in the meantime is the same person. */
function laterThan(list: Made[], m: Made): Made | undefined {
  const t = decodeTogether(m.code)!, key = linkKey(t);
  return list.slice(0, list.findIndex((x) => x.code === m.code)).find((x) => {
    const y = decodeTogether(x.code)!, mine = (p: Person) => !!m.me && !!x.me && same(p.name, m.me);
    // One made out of a link of the same times says the same of the others: with other times it may come from an older answer (WCW-263).
    const from = () => (x.from ?? []).some((c) => { const v = decodeTogether(c); return !!v && linkKey(v) === key; }) && t.people.slice(1).every((p) => mine(p) || y.people.some((q) => same(q.name, p.name) && q.free.join() === p.free.join()));
    return (linkKey(y) === key || from()) && t.people.every((p) => mine(p) || y.people.some((q) => same(q.name, p.name)));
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
    // The newest answer comes first.
    const place = sent?.answers?.indexOf(m.code) ?? -1, before = place >= 0 && sent!.answers!.indexOf(code) > place;
    return after || (k.people.length > t.people.length && keys.has(linkKey(k)) && holds(k, t, t.people.slice(1), before)) ? [{ code: m.code, n: k.people.length }] : [];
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

/**
 * Everybody in these links (the newest first) with the times that came last, each as a link of their own with its sender.
 * Times that were in an older link too only came along: somebody answered that one after they had been changed.
 * `me`: this phone's owner in a link that was made here. Their own times are those of the last one made, whichever was opened since.
 */
function newestOf(every: (Together & { me?: string })[], first: string[]): Together[] {
  const seen = new Set<string>(), last = new Map<string, Together>(), id = (n: string) => n.toLowerCase();
  const only = (k: Together, p: Person) => ({ ...k, people: [k.people[0], p] });
  for (const k of [...every].reverse()) {
    for (const p of k.people.slice(1)) {
      if (!seen.has(said(k, p))) last.set(id(p.name), only(k, p));
      seen.add(said(k, p));
    }
  }
  const own = every.flatMap((k) => k.people.slice(1).filter((p) => k.me && same(p.name, k.me)).map((p) => only(k, p)))[0];
  if (own) last.set(id(own.people[1].name), own);
  return [...new Set([...first, ...every.flatMap((k) => k.people.slice(1).map((p) => p.name))].map(id))].map((n) => last.get(n)!);
}
/**
 * In a group chat everybody taps the first link, so each answer comes back as a link of its own and nobody ever saw all of
 * them together (WCW-263). Who else answered this very link, as far as this phone has seen, and the link that holds them all.
 * Only ever offered: the same times may have gone to two people who don't know of each other (WCW-252). An answer about
 * other days than these says nothing about them, so it stays out.
 */
export interface Others {
  code: string;
  /** who comes in */
  names: string[];
  /** who doesn't fit any more */
  full: string[];
  /** names that came with different times: one person who changed theirs, or two of one name. The link holds one of them */
  twice: string[];
  /** ideas that don't fit any more */
  lost: string[];
}
export function othersWhoAnswered(t: Together): Others | null {
  if (t.people.length < 2) return null;
  const sent = entryOf(loadSent(), t), days = daysOf(t);
  const keys = new Set([linkKey(t), ...(sent ? [sent.key, ...(sent.also ?? [])] : [])]);
  // What came last at the top, also when an older answer is the one on screen: nobody's older times come back in.
  const made = loadMade(), codes = [...new Set([...(sent ? [...(sent.answers ?? []), sent.code] : []), ...made.map((m) => m.code)])], here = encodeTogether(t);
  const every: (Together & { me?: string })[] = (codes.includes(here) ? codes : [here, ...codes]).flatMap((c) => {
    const k = decodeTogether(c);
    if (!k || k.people.length < 2 || !keys.has(linkKey(k)) || !days.every((d) => daysOf(k).includes(d))) return [];
    return [{ ...k, me: made.find((m) => m.code === c)?.me, people: k.people.map((p) => ({ ...p, free: marksOf(withMarks({}, daysOf(k), p.free), days) })) }];
  });
  // This phone's owner, under another name in an answer before: not one more person.
  const inIt = (p: Person) => t.people.some((q) => same(q.name, p.name)), mine = (p: Person) => every.some((k) => k.me && same(k.me, p.name));
  if (t.people.some(mine)) every.splice(0, every.length, ...every.map((k) => ({ ...k, people: k.people.filter((p, i) => !i || inIt(p) || !mine(p)) })));
  // Whoever is on screen first, and in the order they are there.
  const all = joinTogether({ ...t, people: t.people.slice(0, 1) }, newestOf(every, t.people.slice(1).map((p) => p.name)));
  const names = all.people.slice(t.people.length).map((p) => p.name);
  if (!names.length) return null;
  const said = every.flatMap((k) => k.people.slice(1)), once = (list: string[]) => list.filter((n, i) => list.findIndex((x) => same(x, n)) === i);
  return {
    code: encodeTogether(all), names,
    full: once(said.map((p) => p.name).filter((n) => !all.people.some((q) => same(q.name, n)))),
    twice: all.people.slice(1).filter((p) => !made.some((m) => m.me && same(m.me, p.name)) && said.some((q) => same(q.name, p.name) && q.free.join() !== p.free.join())).map((p) => p.name),
    lost: (all.ideas?.length ?? 0) < MAX_IDEAS ? [] : once(every.flatMap((k) => (k.ideas ?? []).filter((_, i) => k.people.some((p) => p.votes?.[i])))).filter((idea) => !all.ideas!.some((x) => same(x, idea))),
  };
}
/** All of them in one link, made here out of the one on screen; `me`: this phone's owner in it. */
export function noteJoined(code: string, before: string, me?: string) {
  const list = loadMade(), kept = list.flatMap((m, i): [Made, number][] => (m.code === before || m.code === code ? [[m, list.length - 1 - i]] : [])), known = loadSent().some((s) => s.answers?.includes(code));
  noteMade(code, before, { ...(me ? { me } : {}), apart: { code: before, all: code, ...(kept.length ? { kept } : {}), ...(known ? { known } : {}) } });
}
/** Whether `takeApart` can still bring back the link before it: nobody else has this one. */
export const canTakeApart = (m: Made | null): boolean => !!m?.apart && !m.went;
/** Back to the link before several answers were put together, with one's own times as they are by now, and whoever was added here since. Returns that link's code. */
export function takeApart(code: string): string | null {
  const m = madeHere(code);
  if (!m?.apart || m.went) return null;
  const { code: back, all: first, kept = [], known } = m.apart, rest = loadMade().filter((x) => x.code !== code);
  // The link as it was put together, and every version of it since.
  const at = m.from?.indexOf(back) ?? -1, gone = [code, first, ...(m.from ?? []).slice(0, at < 0 ? 5 : at)];
  // Each where it was: whichever is the first is taken for the newest.
  for (const [x, after] of kept.reverse()) rest.splice(Math.max(0, rest.length - after), 0, x);
  saveMade(rest);
  save(loadSent().map((s) => ({ ...s, ...(gone.includes(s.code) ? { code: back } : {}), ...(s.answers ? { answers: s.answers.filter((c) => !gone.includes(c) || (known && c === first)) } : {}) })));
  // Times changed in between were meant for this one just as well, and somebody added in between is nowhere else.
  const all = decodeTogether(code)!, one = decodeTogether(back)!, was = decodeTogether(first)!;
  const next = all.people.reduce((t, p, i) => {
    // Everybody keeps their place in a link, also under a name put right since.
    const before = was.people[i]?.name ?? "";
    if (before && !(m.me && same(p.name, m.me) && t.people.some((q) => same(q.name, before)) && said(all, p) !== said(was, was.people[i]))) return t;
    const votes = (all.ideas ?? []).filter((_, k) => p.votes?.[k]), wide = withIdeas({ ...t, people: t.people.map((q) => (same(q.name, before) ? { ...q, name: p.name } : q)) }, votes);
    return withPerson(wide, { name: p.name, free: p.free, votes: votesWith(wide.ideas ?? [], [], votes) });
  }, one), c = encodeTogether(next);
  if (c === back) return back;
  noteCorrected(one, next);
  noteMade(c, back, m.me ? { me: m.me } : {});
  return c;
}
/**
 * What this phone's owner answered already to the same person about the same days, for a link they aren't in: somebody
 * else's answer to the link they answered too, or that link corrected (WCW-263). It asked all of it a second time.
 * In the shape of an answer in progress, which it is from then on.
 */
export function answeredBefore(t: Together): (AnswerDraft & { code: string }) | null {
  const about = draftKey(t);
  for (const m of loadMade()) {
    const k = decodeTogether(m.code)!, p = m.me ? k.people.slice(1).find((q) => same(q.name, m.me!)) : undefined;
    if (!p || draftKey(k) !== about || t.people.some((q) => same(q.name, p.name))) continue;
    const said = (k.ideas ?? []).filter((_, i) => p.votes?.[i]), here = (idea: string) => (t.ideas ?? []).includes(idea);
    // Ideas of one's own come along into the same link; another link is about something else.
    return { code: m.code, link: linkKey(k), about, name: p.name, chips: [], taps: p.free, votes: said.filter(here), added: linkKey(k) === linkKey(t) ? said.filter((idea) => !here(idea)) : [], at: Date.now() };
  }
  return null;
}
/** Whether somebody else's link was answered on this phone, in the time such links last (WCW-263: a link of one's own after that). */
export const hasAnswered = (): boolean => loadMade().some((m) => { const [first, ...rest] = decodeTogether(m.code)!.people; return !!m.me && !same(first.name, m.me) && rest.some((p) => same(p.name, m.me!)); });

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
