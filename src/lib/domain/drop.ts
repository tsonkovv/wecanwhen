/**
 * Drop it in (Wave 1, slice 1): one line of plain text, read as a plan, a task, something to buy, a poll or a cost,
 * with its name, day, hours, amount and answers. "pizza Fri?", "koš v neděli", "mleko", "kino pátek nebo sobota?",
 * "czynsz 4500 zł". Rules only: nothing leaves the phone. What comes out is a proposal for the card; nothing is
 * saved here, and `sure` says when the type is a guess.
 *
 * Pure: no framework, no clock of its own (pass `today` and `now`).
 */
import { fold, MONTH_NAME, PART_HOURS, readWhen, type Part, type When, type WordLang } from "./dayWords";
import { AND, ASK, ASK_ANY, ASK_LATER, ASK_YES_NO, BIRTHDAY, BUY, CHORE, COST, DO, EITHER, EVENT, FETCH, GIFT, GO, GROCERY, GROCERY_PAIR, HANGING, isInfinitive, NEW, OR, PAID, PAID_LEAD, PARTY, REQUEST, SLOTS, WITH } from "./dropWords";
import { parseAmountMinor, type Currency } from "./money";
import { parseQuickPlan, parseQuickTask, plusDays, removeSpans, type RepeatPick } from "./quickEntry";

export type DropKind = "event" | "task" | "shopping" | "poll" | "expense";
export const DROP_KINDS: readonly DropKind[] = ["event", "task", "shopping", "poll", "expense"];
export type DropAnswer = { label: string; date?: string; from?: string; to?: string };

/** Everything the line said, whatever it turns out to be: another type on the card uses the same parts. */
export type Drop = {
  kind: DropKind;
  /** False when nothing in the line gave the type away. */
  sure: boolean;
  title: string;
  date?: string;
  /** Days from `date` it may be: "weekend" 2, "next week" 7. */
  within?: number;
  /** Hours that were typed. */
  from?: string;
  to?: string;
  /** Hours it usually has ("kino" → 20:00), when none were typed: a wish for the best shared time, not a fact. */
  usual?: { from: string; to: string };
  allDay?: boolean;
  repeat?: RepeatPick;
  /** Somebody named in the line: whose task it is, or who paid. */
  who?: string;
  /** As typed, for the amount field ("4 500", "12,50"). */
  amount?: string;
  currency?: Currency;
  /** Each thing to buy, amounts still in front ("2 milk"). */
  items?: string[];
  answers?: DropAnswer[];
  /** A question a yes or a no answers. */
  yesNo?: boolean;
  /** Last day, when the line gave a first and a last one ("19-21 Feb"). */
  until?: string;
};

export type DropContext = {
  today: string;
  now?: string;
  /** The app's language: what two-letter days and the like are read as. */
  lang?: WordLang;
  people?: readonly { id: string; name: string }[];
  /** Asks whether something was on a list here before (folded name): then it is something to buy. */
  bought?: (title: string) => boolean;
};

const CURRENCIES: [string, Currency][] = [["€|eur|euro|euros|eura|evro|evra|євро|евро", "EUR"], ["kč|kc|czk|korun|koruny|korunu|koron|kacek|kaček|kačky", "CZK"], ["zł|zl|pln|złotych|złote|złoty|zlotych|zeta|zety|zetów", "PLN"], ["£|gbp|quid|pounds?", "GBP"], ["\\$|usd|dollars?|bucks", "USD"]];
const CURRENCY = fold(CURRENCIES.map(([w]) => w).join("|"));
const currencyOf = (w: string | undefined) => (w ? CURRENCIES.find(([x]) => new RegExp(`^(?:${fold(x)})$`, "u").test(w))?.[1] : undefined);
const NUMBER = String.raw`\d{1,3}(?:[  ]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{3})*(?:[.,]\d{1,2})?`;
const MONEY = new RegExp(String.raw`(?<![\p{L}\d.,:])(?:(${CURRENCY})\s?)?(${NUMBER})(\s?(?:k|tis|tisic\p{L}*|tys|tysi\p{L}*|тис|тисяч\p{L}*|хил|хиляд\p{L}*|grand|thousand)(?![\p{L}\d])\.?)?(,-|\.-)?(?:\s?(${CURRENCY}))?(?![\p{L}\d:%]|[.,]\d)`, "gu");

type Money = { start: number; end: number; raw: string; currency?: Currency; /** It can't be a count or an hour. */ plain: boolean };
/** Amounts in the line. `plain`: with a currency, cents or ",-" it is money whatever stands around it. */
function moneyIn(f: string, line: string): Money[] {
  const out: Money[] = [];
  for (const m of f.matchAll(MONEY)) {
    const [whole, c1, num, k, dash, c2] = m;
    const at = m.index + whole.indexOf(num);
    let raw = line.slice(at, at + num.length).trim();
    if (k) raw = String(Number(raw.replace(",", ".")) * 1000);
    if (parseAmountMinor(raw) === null) continue;
    out.push({ start: m.index, end: m.index + whole.length, raw, currency: currencyOf(c1 ?? c2), plain: !!(c1 || c2 || dash || k || /[.,]\d{2}$/.test(num)) });
  }
  return out;
}

const cap = (s: string) => (s ? s.charAt(0).toLocaleUpperCase() + s.slice(1) : s);
const HANG_END = new RegExp(String.raw`(?:^|\s)(?:${fold(HANGING)})$`, "u");
const HANG_START = new RegExp(String.raw`^(?:${fold("at|on|from|by|in|until|till|v|ve|do|od|w|we|в|у|до|від|от")})\s`, "u");
/** What is left of a line once its day, hours and amount are out. */
function tidy(s: string): string {
  let t = s.replace(/\s{2,}/g, " ").trim();
  for (;;) {
    const f = fold(t);
    const end = HANG_END.exec(f), start = HANG_START.exec(f);
    const next = (end ? t.slice(0, end.index) : start ? t.slice(start[0].length) : t).replace(/^[\s,;:–—-]+|[\s,;:–—?!.-]+$/gu, "");
    if (next === t) return t;
    t = next;
  }
}
const words = (f: string): string[] => f.match(/[\p{L}\d][\p{L}\d'’-]*/gu) ?? [];

type Read = When & { allDay?: boolean; title: string; until?: string; /** No day was typed, only an hour. */ dayGuessed?: boolean };
const FIRST_OF_TWO = new RegExp(String.raw`(?<![\p{L}\d.,:])(\d{1,2})\.?\s?[-–—]\s?(?=\d{1,2}(?:\.|st|nd|rd|th)?\s?(?:(?:${MONTH_NAME})(?![\p{L}\d])|\d{1,2}\.(?!\d)))`, "u");
/** Day and hours in any of the five languages: the other languages' words first, then the English reader on the rest. */
function readAll(line: string, ctx: DropContext, langs: WordLang[]): Read {
  const f = fold(line);
  const two = FIRST_OF_TWO.exec(f);
  if (two) {
    // "19-21 Feb", "19.–21. 2.": the last day has the month, the first one is that many days before it.
    const last = readAll(" ".repeat(two.index + two[0].length) + line.slice(two.index + two[0].length), ctx, langs);
    const back = last.date ? (Number(last.date.slice(8)) - Number(two[1]) + 31) % 31 : 0;
    if (last.date && back > 0 && back < 31 && Number(two[1]) <= Number(last.date.slice(8))) {
      const spans = [{ kind: "day" as const, start: two.index, end: two.index + two[0].length }, ...last.spans];
      return { ...last, date: plusDays(last.date, -back), until: last.date, spans, title: tidy(removeSpans(line, spans)) };
    }
  }
  // "sb-nd", "Fri–Sun": two days with a dash are the first and the last one.
  const pair = /(?<![\p{L}\d])(\p{L}{2,9})\s?[-–—]\s?(\p{L}{2,9})(?![\p{L}\d])/u.exec(f);
  if (pair) {
    const [a, b] = [pair[1], pair[2]].map((w) => readWhen(cap(w), { today: ctx.today, langs }).date ?? parseQuickPlan(cap(w), ctx.today).date);
    if (a && b && a !== b) {
      const rest = line.slice(0, pair.index) + " ".repeat(pair[0].length) + line.slice(pair.index + pair[0].length), more = readAll(rest, ctx, langs);
      return { ...more, date: a, until: b > a ? b : plusDays(b, 7), spans: [...more.spans, { kind: "day" as const, start: pair.index, end: pair.index + pair[0].length }].sort((x, y) => x.start - y.start), title: more.title };
    }
  }
  const own = readWhen(line, { today: ctx.today, langs });
  let masked = line;
  for (const s of own.spans) masked = masked.slice(0, s.start) + " ".repeat(s.end - s.start) + masked.slice(s.end);
  const every = own.repeat ? undefined : parseQuickTask(masked, ctx.today, ctx.now ?? "00:00", []);
  const spans = [...own.spans];
  const out: Read = { ...own, spans, title: "" };
  if (every?.repeat) {
    out.repeat = every.repeat;
    if (!out.date && every.due) out.date = every.due;
    for (const s of every.spans.filter((x) => x.kind === "repeat")) { spans.push({ kind: "repeat", start: s.start, end: s.end }); masked = masked.slice(0, s.start) + " ".repeat(s.end - s.start) + masked.slice(s.end); }
  }
  const q = parseQuickPlan(masked, ctx.today, ctx.now);
  for (const s of q.spans) {
    if (s.kind === "day" && !own.date && q.date) {
      out.date = q.date;
      if (/weekend/.test(f.slice(s.start, s.end)) && q.date > ctx.today) out.within = 2;
      // "next week" never got here; "tonight" is an evening without hours.
      if (/tonight/.test(f.slice(s.start, s.end)) && !out.from) out.part = "evening";
      spans.push(s);
    } else if (s.kind === "time" && !own.from && q.from) {
      out.from = q.from;
      // The English reader gives every plan two hours. Only an end that was typed is an end.
      if (/\d\s*(?:-|–|—|to|till|until)\s*\d/.test(f.slice(s.start, s.end))) out.to = q.to;
      spans.push(s);
    } else if (s.kind === "allDay") { out.allDay = true; spans.push(s); }
  }
  if (!out.from && out.date && !out.allDay) {
    // "kolacja sob 19", "cinema Fri 8": a bare number after the day of something that happens is its hour.
    for (const s of spans) {
      const m = s.kind === "day" ? /^\s+(?:(?:from|after|around|about|od|okolo|kolem|okolo|cca|asi|od ok\.?)\s+)?(\d{1,2})(?=\s*[?!]?\s*$|\s+\p{L}{2})/u.exec(f.slice(s.end)) : null;
      const after = m ? f.slice(s.end + m[0].length) : "", h = m ? Number(m[1]) : 0;
      if (!m || h < 1 || h > 23 || new RegExp(`^\\s*(?:${CURRENCY}|ks|x|kg|g|l|ml|let|lat|lidi|osob|people|dn[iíuy])(?![\\p{L}\\d])`, "u").test(after)) continue;
      const w = words(f);
      if (!w.some((x) => EVENT(x) || EITHER(x) || GO(x)) && !WITH.test(f)) continue;
      out.from = `${String(h < 8 || (h < 12 && /vecer|kolacj|dinner|cinema|kino|pub|pivo|piwo|drinks/.test(f)) ? h + 12 : h).padStart(2, "0")}:00`;
      spans.push({ kind: "time", start: s.end, end: s.end + m[0].length });
      break;
    }
  }
  if (!out.date && out.from) {
    out.dayGuessed = true;
    // An hour and no day: today while it is still to come.
    out.date = out.from > (ctx.now ?? "00:00") ? ctx.today : plusDays(ctx.today, 1);
  }
  if (!out.date && out.part) out.date = ctx.today;
  spans.sort((a, b) => a.start - b.start);
  // "yesterday's groceries": the day is read and the word stays.
  out.title = tidy(removeSpans(line, spans.filter((s) => !/^['’]s/.test(line.slice(s.end)))));
  return out;
}

const stem = (name: string) => fold(name.trim().split(/\s+/)[0]).replace(/[aeiouyаеиіоуя]$/u, "");
/** Somebody from the space named in the line, also with a case ending: "pro Petra", "dla Oli", "Sam paid". */
function personIn(line: string, people: DropContext["people"] = []): { id: string; start: number; end: number; first: boolean } | undefined {
  const f = fold(line);
  for (const m of f.matchAll(/(?:(?<![\p{L}\d])(for|pro|dla|za|для|за)\s+)?@?([\p{L}][\p{L}'-]*)/gu)) {
    const word = m[2];
    const p = people.find((x) => { const s = stem(x.name), full = fold(x.name.trim().split(/\s+/)[0]); return full.length > 1 && (word === full || (s.length >= 3 && word.startsWith(s) && word.length <= full.length + 3)); });
    if (p) return { id: p.id, start: m.index, end: m.index + m[0].length, first: m.index === f.search(/\S/) };
  }
  return undefined;
}

const isBuyable = (part: string, ctx: DropContext) => {
  const f = fold(part).replace(/^\d+(?:[.,]\d+)?\s*(?:x|×|kg|g|dkg|dag|l|ml|dl|ks|szt|pcs|pack|packs|bal|baleni)?\.?\s+/u, "").replace(/\s+\d{1,3}\s*(?:x|×|kg|g|dkg|dag|l|ml|dl|ks|szt)?\.?$/u, "").trim();
  if (!f) return false;
  if (GROCERY_PAIR.test(f) || ctx.bought?.(f)) return true;
  const w = words(f);
  // "6 piv", "2 lampy": a number in front of one or two words is a count of something to buy.
  if (/^\s*\d{1,2}\s*(?:x|×)?\s/.test(part) && w.length <= 2) return true;
  return w.length <= 4 && w.some((x) => GROCERY(x) || EITHER(x) || GIFT(x));
};

function usualFor(f: string, part: Part | undefined): Drop["usual"] {
  const slot = SLOTS.find(([re]) => re.test(f));
  if (slot && (!part || (part === "evening") === (slot[1] >= "17"))) return { from: slot[1], to: slot[2] };
  if (part) return { from: PART_HOURS[part][0], to: PART_HOURS[part][1] };
  return undefined;
}

/** "pizza or sushi", "cinema Fri or Sat?", "wtorek czy środa": the answers and what they are for. */
function answersIn(line: string, ctx: DropContext, langs: WordLang[]): { title: string; answers: DropAnswer[]; date?: string } | undefined {
  const f = fold(line);
  // A Polish question may begin with "czy": that one asks, the next one chooses.
  const from = /^\s*(?:czy|чи|или)\s/u.exec(f)?.[0].length ?? 0;
  const cuts: [number, number][] = [];
  OR.lastIndex = 0;
  for (const m of f.slice(from).matchAll(OR)) cuts.push([from + m.index, from + m.index + m[0].length]);
  if (!cuts.length) return undefined;
  // "pizza, sushi or burgers": commas count once there is an "or".
  for (const m of f.slice(0, cuts[cuts.length - 1][0]).matchAll(/\s*,\s*/gu)) cuts.push([m.index, m.index + m[0].length]);
  cuts.sort((a, b) => a[0] - b[0]);
  const parts: string[] = [];
  let at = from;
  for (const [a, b] of cuts) { parts.push(line.slice(at, a)); at = b; }
  parts.push(line.slice(at));
  let lead = "";
  const colon = /^([^:]{2,60}):\s+/u.exec(parts[0]);
  if (colon && !/\d$/.test(colon[1])) { lead = colon[1]; parts[0] = parts[0].slice(colon[0].length); }
  // "barva do ložnice, modrá nebo zelená?": what comes before the first comma is what it is about.
  if (!lead && parts.length > 2 && /^\s*,/.test(line.slice(cuts[0][0])) && (ASK.test(fold(parts[0])) || (words(parts[0]).length > 2 && parts.slice(1).every((p) => words(p).length < 3)))) lead = parts.shift()!;
  // "dinner at 7 or 8?": the same evening, another hour.
  const hour = /(?<!\d)(\d{1,2})\s*$/.exec(parts[0]), sameHour = !!hour && Number(hour[1]) < 24 && parts.slice(1).every((p) => /^\s*\d{1,2}\s*[?!]?\s*$/.test(p));
  // "zbiórka 9 czy 10?" has no "o": with a choice of two numbers they can only be hours.
  const firstRead = readAll(sameHour && hour ? `${parts[0].slice(0, hour.index)}at ${hour[1]}` : parts[0].trim(), ctx, langs);
  if (!lead && sameHour && hour && firstRead.from) {
    const pm = Number(firstRead.from.slice(0, 2)) - Number(hour[1]);
    return { title: firstRead.title, answers: [firstRead.from, ...parts.slice(1).map((p) => `${String((parseInt(p, 10) + (parseInt(p, 10) < 12 ? pm : 0)) % 24).padStart(2, "0")}:00`)].map((from) => ({ label: "", date: firstRead.date, from })) };
  }
  // "paint the hall green or blue?": as many words from its end as the other answers have.
  const p0 = parts[0].trim().split(/\s+/), others = Math.max(...parts.slice(1).map((p) => words(p).length));
  if (!lead && p0.length >= others + 2 && others <= 2 && !/\s(?:and|&|a|i|та|и)\s/.test(parts[0]) && (DO(fold(p0[0])) || GO(fold(p0[0])) || ASK.test(fold(parts[0].trim())) || isInfinitive(p0[0], !langs.some((l) => l !== "en")))) { lead = p0.slice(0, -others).join(" "); parts[0] = p0.slice(-others).join(" "); }
  // "indická nebo čína na oběd", "airbnb or hotel for Porto": the last answer carries what they are both for.
  const tail = /(?<=\p{L})\s+((?:for|na|do|pro|k|ke|dla|this|after|before|po|pred|przed|на|для|за|після|след)\s+\p{L}.*)$/u.exec(parts[parts.length - 1]);
  if (!lead && tail && parts.slice(0, -1).every((p) => !/\s(?:for|na|do|pro|k|ke|dla|this|на|для|за)\s/u.test(` ${p} `)) && !readAll(tail[1], ctx, langs).date) {
    lead = tail[1].replace(/^for\s+/i, "");
    parts[parts.length - 1] = parts[parts.length - 1].slice(0, tail.index);
  }
  const read = parts.map((p) => readAll(p.trim(), ctx, langs));
  const days = read.filter((r) => r.spans.some((s) => s.kind === "day" || s.kind === "time"));
  if (days.length === read.length || (days.length > 1 && read.every((r) => r.spans.length || !r.title))) {
    // Each answer is a time. What is left of the first (or the last) says for what.
    const names = read.map((r) => r.title), what = lead || names[0] || names[names.length - 1];
    const own = names.filter(Boolean).length > 1 && names[0] !== names[names.length - 1];
    let day = read.find((r) => r.date)?.date;
    const answers = read.map((r, i): DropAnswer => {
      const said = r.spans.some((s) => s.kind === "day");
      if (said) day = r.date;
      return { label: own ? cap(names[i]) : "", date: said ? r.date : day, ...(r.from ? { from: r.from, ...(r.to ? { to: r.to } : {}) } : usualFor(fold(line), r.part) ?? {}) };
    });
    return { title: tidy(what), answers };
  }
  // "doma nebo v restauraci": an answer keeps its preposition.
  const labels = read.map((r, i) => (r.spans.length ? r.title : parts[i].trim().replace(/[?!.,\s]+$/, "")));
  if (labels.some((l) => !l)) return undefined;
  // "dinner pizza or sushi", "film Dune nebo Barbie": the first answer without what the question is about.
  const first = words(fold(labels[0]));
  if (!lead && first.length > 1 && first.length > words(fold(labels[labels.length - 1]).replace(/^(?:v|ve|w|we|u|na|do|at|in|в|у)\s+(?=\p{L}+$)/u, "")).length && (EVENT(first[0]) || BIRTHDAY.test(first[0]) || /^(?:film|na|for|do|k|ke|w|we|v|ve)$/u.test(first[0]))) {
    const skip = /^(?:na|for|do|k|ke|w|we|v|ve)$/u.test(first[0]) && first.length > 2 ? 2 : 1;
    const cut = labels[0].split(/\s+/);
    lead = cut.slice(0, skip).join(" ");
    labels[0] = cut.slice(skip).join(" ");
  }
  return { title: lead ? tidy(lead) : "", answers: labels.map((l) => ({ label: cap(l) })), date: read.find((r) => r.date)?.date };
}

/** The languages this line may be in, the app's first. A letter only one of them has settles it. */
function langsFor(line: string, lang: WordLang): WordLang[] {
  const l = line.toLowerCase();
  const said: WordLang[] = [/[ěřů]|[čšž]|[áéíýúóťďň]/u.test(l) ? "cs" : undefined, /[łąęśźżćń]/u.test(l) ? "pl" : undefined, /[іїєґ]/u.test(l) ? "uk" : undefined, /[ъщ]/u.test(l) ? "bg" : undefined].filter((x): x is WordLang => !!x);
  return [...new Set([lang, ...said])];
}

export function readDrop(raw: string, ctx: DropContext): Drop {
  let line = raw.normalize("NFC").replace(/\s+/g, " ").trim();
  // "can someone walk the dog tonight?" is the job, asked nicely.
  const request = REQUEST.exec(fold(line));
  if (request && request[0].length < line.length) line = line.slice(request[0].length).replace(/\s*\?$/, "");
  const f = fold(line);
  const langs = langsFor(line, ctx.lang ?? "en");
  const asks = /\?\s*$/.test(line);
  const read = readAll(line, ctx, langs);
  const base = { date: read.date, within: read.within, from: read.from, to: read.to, allDay: read.allDay, repeat: read.repeat, until: read.until };
  const out = (kind: DropKind, sure: boolean, more: Partial<Drop> = {}): Drop => {
    const d = { kind, sure, title: cap(read.title), usual: read.from || read.allDay ? undefined : usualFor(f, read.part), ...base, ...more };
    return Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined)) as Drop;
  };
  if (!line) return out("event", false, { title: "" });
  const all = words(f);
  const rest = words(fold(read.title)), restRaw = words(read.title);
  const english = !langs.some((l) => l !== "en");
  const isDo = (i: number) => rest[i] !== undefined && !GO(rest[i]) && (DO(rest[i]) || isInfinitive(restRaw[i], english));
  // "grandad 80th": nobody's 80th is a day of the month.
  const hasEvent = rest.some((w) => EVENT(w) || /^(?:3[2-9]|[4-9]\d)(?:th|st|nd|rd|ty|tka)$/.test(w)) || BIRTHDAY.test(f);
  const hasCost = rest.some((w) => COST(w));
  const isPaid = PAID.test(f);

  /* ---- money ---- */
  const inWhen = (m: Money) => read.spans.some((s) => m.start < s.end && m.end > s.start && s.kind !== "allDay");
  const money = moneyIn(f, line);
  // "12.50" is money, also where the clock reader saw ten to one: only a day or something to go to makes it an hour.
  const cents = money.find((m) => m.plain && (!inWhen(m) || (!!m.currency || (!read.spans.some((s) => s.kind === "day") && !hasEvent))));
  const bare = money.filter((m) => !m.plain && !inWhen(m)).sort((a, b) => b.raw.length - a.raw.length)[0];
  const after = (m: Money) => { let t = f; for (const s of read.spans) t = t.slice(0, s.start) + " ".repeat(s.end - s.start) + t.slice(s.end); return tidy(t.slice(m.end)); };
  const atEdge = (m: Money) => !after(m) || isPaid || (Number(m.raw.replace(/\s/g, "")) >= 100 && /^(?:za|for|на|за)\s/.test(fold(f.slice(m.end).trim())));
  const counts = (m: Money) => Number(m.raw.replace(/\s/g, "").replace(",", ".")) < 25 && !isPaid && !hasCost;
  const amount = cents ?? (bare && (isPaid || hasCost || atEdge(bare)) && !(counts(bare) && (isBuyable(read.title, ctx) || hasEvent || rest.length === 1)) ? bare : undefined);

  /* ---- a choice ---- */
  if (!amount || (!amount.currency && !isPaid)) {
    const choice = answersIn(line, ctx, langs);
    if (choice && choice.answers.length > 1 && !BUY.test(f)) {
      const { title, answers, date } = choice;
      const isDays = answers.some((a) => a.date);
      return out("poll", true, { title: cap(isDays || title ? title : line.replace(/[?!.\s]+$/, "")), answers: answers.slice(0, 8), date: isDays ? undefined : date, from: undefined, to: undefined, within: undefined, usual: undefined });
    }
  }

  if (amount) {
    const person = personIn(line, ctx.people);
    const paidBy = person && (person.first || /(?<![\p{L}])(?:paid|zaplatil|platil|zaplacil|placil|заплати)/u.test(f)) && !/(?<![\p{L}])(?:owes?|dluzi|wisi)(?![\p{L}])/u.test(f) ? person : undefined;
    const spans = [...read.spans.filter((s) => s.kind === "day" && !/^['’]s/.test(line.slice(s.end))), amount, ...(paidBy ? [paidBy] : [])].sort((a, b) => a.start - b.start);
    let title = tidy(removeSpans(line, spans));
    const lead = PAID_LEAD.exec(fold(title));
    if (lead) title = tidy(title.slice(lead[0].length)).replace(/^(?:for|off|on|za|na)\s+/iu, "");
    return out("expense", amount.plain || isPaid || hasCost, {
      title: cap((title || tidy(removeSpans(line, spans))).replace(/^(?:for|za|за)\s+(?=\S)/iu, "")), amount: amount.raw, currency: amount.currency, who: paidBy?.id, date: read.dayGuessed ? undefined : read.date, until: undefined,
      from: undefined, to: undefined, usual: undefined, within: undefined, repeat: read.repeat,
    });
  }

  /* ---- a question with no plan in it ---- */
  const ask = ASK.exec(f) ?? (asks ? ASK_ANY.exec(f) : null);
  if ((ask || (asks && ASK_LATER.test(f))) && !(ask && /^(?:co|as)$/.test(ask[1]) && read.repeat)) {
    const any = !!ask && ASK_ANY.test(ask[1]), yesNo = !!ask && ASK_YES_NO.test(ask[1]);
    // "shall we go to the cinema Friday?" is a plan with a question mark, "should we get a dog?" isn't.
    if (!((yesNo || any) && (hasEvent || all.some((w) => GO(w) || EITHER(w))) && read.date) && (asks || !yesNo)) {
      return out("poll", true, { title: cap(line.replace(/[?!.\s]+$/, "")), answers: [], yesNo: yesNo || undefined, from: undefined, to: undefined, usual: undefined, within: undefined });
    }
  }

  /* ---- things to buy, said so ---- */
  const fetch = FETCH.exec(fold(read.title));
  const list = (text: string) => text.split(new RegExp(AND.source, "gu")).map((x) => tidy(x)).filter(Boolean);
  const asItems = (whole: string) => {
    // "lékárna: ibalgin a náplasti": where from, then what.
    const text = whole.replace(/^[^:,]{2,30}:\s+/u, "");
    // "rajčata cibule česnek": nothing between them, and each one is something to buy.
    const bare = text.split(/\s+/);
    if (bare.length > 2 && !/[,;+]/.test(text) && !GROCERY_PAIR.test(fold(text)) && bare.every((w) => GROCERY(fold(w)) && !/^(?:kureci|hovezi|veprove|mlete|olivovy|toaletni|kuchynske|praci|hroznove|toustovy|drubezi|zolty|wieprzowe|wolowe|mielone|toilet|washing-up|oat|sweet|wholemeal)$/.test(fold(w)))) return bare.map(cap);
    // "mac and cheese" stays one thing: only a list whose every part can be bought is taken apart at "and".
    const byComma = text.split(/\s*[,;+\n]\s*/).map((x) => tidy(x)).filter(Boolean), byAll = list(foldKeep(text));
    const items = byAll.length > byComma.length && byAll.every((x) => isBuyable(x, ctx) || byComma.length > 1) ? byAll : byComma;
    return items.map((x) => cap(x.replace(/^(?:some|the|a|an|nejake|nějaké|nějaký|jakieś|jakiś)\s+/iu, "")));
  };
  if (fetch && !read.from && list(foldKeep(read.title.slice(fetch[0].length))).every((x) => isBuyable(x, ctx))) {
    const text = read.title.slice(fetch[0].length), items = asItems(text);
    return out("shopping", true, { title: items.length === 1 ? items[0] : cap(text), items, usual: undefined });
  }
  const buy = BUY.exec(fold(read.title) + " ");
  if (buy && buy[0].trim() !== fold(read.title)) {
    const text = read.title.slice(buy[0].length);
    if (!text.split(/\s+/).some((w) => /^(?:tickets?|listky|bilety|bilet|jizdenky)$/.test(fold(w)))) {
      const items = asItems(text);
      return out("shopping", true, { title: items.length === 1 ? items[0] : cap(text), items, usual: undefined });
    }
  }

  /* ---- birthdays ---- */
  if (BIRTHDAY.test(f) && !isDo(0) && !rest.some((w) => GIFT(w))) return out("event", true, read.from || PARTY.test(f) ? {} : { allDay: true, usual: undefined });

  /* ---- a job ---- */
  const person = personIn(read.title, ctx.people);
  const asTask = (sure: boolean) => {
    // "bins Sam": theirs. "call Sam" and "Sam's homework" name somebody without giving them the job.
    const give = person && !person.first && person.end >= fold(read.title).length && (!isDo(0) || /^(?:for|pro|dla|для|за|@)/.test(fold(read.title).slice(person.start))) ? person : undefined;
    return out("task", sure, { title: cap(give ? tidy(read.title.slice(0, give.start)) : read.title), who: give?.id, usual: undefined, within: undefined });
  };
  const leadVerb = isDo(0) || (/^\s*\p{L}+:\s/u.test(line) && isDo(1)) || (/^(?:please|pls|prosim|prosze|musim|musime|musisz|musimy|muszę|musze|nezapomenout|nezapomen|need|must|have|trzeba|treba|remember|dont|don't)$/.test(rest[0] ?? "") && (isDo(1) || isDo(2)));
  if (leadVerb || (request && !hasEvent)) return asTask(true);
  // "toaletní papír, mýdlo" goes to the shop, "papír" alone goes out.
  if (GROCERY_PAIR.test(fold(read.title)) && !read.from) return out("shopping", true, { title: asItems(read.title).length === 1 ? asItems(read.title)[0] : cap(read.title), items: asItems(read.title), usual: undefined });
  if (rest.some((w) => CHORE(w)) && !read.from) return asTask(true);

  /* ---- a plan ---- */
  const goes = rest.some((w) => GO(w));
  const either = rest.some((w) => EITHER(w));
  const social = goes || WITH.test(f);
  if (hasEvent || (either && (read.date || asks || social)) || (goes && rest.length > 1)) return read.repeat && !read.from ? asTask(false) : out("event", true);
  if (read.repeat) return asTask(!!rest.length);

  /* ---- a list ---- */
  const plain = list(foldKeep(read.title.replace(/^[^:,]{2,30}:\s+/u, "")));
  if (rest.length && plain.every((x) => isBuyable(x, ctx))) { const items = asItems(read.title); return out("shopping", true, { title: items.length === 1 ? items[0] : cap(read.title), items, usual: undefined }); }
  if (plain.length > 2 && plain.filter((x) => isBuyable(x, ctx)).length * 2 >= plain.length) return out("shopping", true, { items: asItems(read.title), usual: undefined });
  if (rest.some((w) => CHORE(w))) return asTask(true);
  if (plain.length === 1 && isBuyable(read.title, ctx) && !read.from) return out("shopping", true, { items: asItems(read.title), usual: undefined });

  /* ---- only a hint ---- */
  if (NEW.test(fold(read.title)) && !read.from && !asks) return out("shopping", false, { items: [cap(read.title)], usual: undefined });
  if (read.until) return out("event", true);
  if (read.from || (asks && read.date) || social) return out("event", !!read.from || asks);
  if (read.date) return out("event", false);
  if (plain.length > 1) return out("shopping", false, { items: asItems(read.title), usual: undefined });
  return rest.length <= 2 && !asks ? out("shopping", false, { items: [cap(read.title)], usual: undefined }) : asks ? out("poll", false, { title: cap(tidy(line)), answers: [] }) : asTask(false);
}

/** `list()` works on the line as typed; the splitting words are compared as they are, so capitals go. */
const foldKeep = (s: string) => s.replace(/\s(And|A|I|Oraz|Plus)\s/g, (m) => m.toLowerCase());
