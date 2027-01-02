/**
 * Days and hours typed in Czech, Polish, Ukrainian and Bulgarian ("v pátek", "zítra v půl osmé", "w sobotę o 18",
 * "12-go"), and the few English ones the one-line reader never knew ("12th", "yesterday", "next week"). It finds
 * them in a line and says where they stand; what it leaves is read by `parseQuickPlan` (English, "19:30", "24.12.").
 *
 * People leave accents out on a phone, so everything is compared without them (`fold`), and a letter always stays
 * one letter: a place in the folded line is the same place in the line.
 *
 * Pure: no framework, no clock of its own (pass `today`).
 */
import { nextWeekday, plusDays, weekdayOf } from "./quickEntry";

export type WordLang = "en" | "cs" | "pl" | "uk" | "bg";

const PLAIN: Record<string, string> = { "ł": "l", "Ł": "l", "’": "'", "‘": "'", "ʼ": "'", "´": "'", "`": "'", " ": " " };
/** Lower case, no accents, the same length: "Půl osmé" → "pul osme". */
export function fold(s: string): string {
  let out = "";
  for (const c of s) {
    const plain = PLAIN[c] ?? c.normalize("NFD")[0].toLowerCase();
    out += plain.length === c.length ? plain : c;
  }
  return out;
}

export type Found = { kind: "day" | "time" | "allDay" | "repeat"; start: number; end: number };
export type Part = "morning" | "midday" | "afternoon" | "evening";
export type When = {
  date?: string;
  /** How many days from `date` it may be ("weekend": 2, "next week": 7). Left out when it is that one day. */
  within?: number;
  from?: string;
  to?: string;
  /** Only the part of the day was said ("večer"), not an hour. */
  part?: Part;
  repeat?: "day" | "week" | "2week" | "month";
  spans: Found[];
};

const A = String.raw`(?<![\p{L}\d])`; // a word begins
const Z = String.raw`(?![\p{L}\d])`; // ... and ends
const rx = (body: string, flags = "u") => new RegExp(`${A}(?:${fold(body)})${Z}`, flags);

/** Whole words for each day, 0 = Sunday, with their cases. */
const DAYS: Record<Exclude<WordLang, "en">, string[]> = {
  cs: ["neděle|neděli|nedele", "pondělí|pondělí|pondělek|pondělka|pondělku", "úterý|úterek|úterka|úterku", "středa|středu|středy|středě", "čtvrtek|čtvrtka|čtvrtku", "pátek|pátku|pátky", "sobota|sobotu|soboty|sobotě"],
  pl: ["niedziela|niedzielę|niedzieli|niedz", "poniedziałek|poniedziałku|pon", "wtorek|wtorku|wtorki", "środa|środę|środy|środzie|środ", "czwartek|czwartku|czw", "piątek|piątku|piątki", "sobota|sobotę|soboty|sobocie|sob"],
  uk: ["неділя|неділю|неділі", "понеділок|понеділка", "вівторок|вівторка", "середа|середу|середи", "четвер|четверга", "п'ятниця|п'ятницю|п'ятниці|пятниця|пятницю", "субота|суботу|суботи"],
  bg: ["неделя|неделята", "понеделник", "вторник", "сряда", "четвъртък", "петък", "събота|съботата"],
};
/** Two letters are words too ("so", "ne", "po"), so they count only where that language is expected. */
const SHORT: Record<Exclude<WordLang, "en">, string[]> = {
  cs: ["ne", "po", "út", "st", "čt", "pá", "so"],
  pl: ["nd|ndz|niedz", "pn|pnd", "wt", "śr", "cz", "pt", "so|sb"],
  uk: ["нд", "пн", "вт", "ср", "чт", "пт", "сб"],
  bg: ["нд|нед", "пн|пон", "вт", "ср", "чт|чет", "пт", "сб|съб"],
};
/** With its accent there is no doubt which language it is. */
const SHORT_ACCENTED = /(?<![\p{L}\d])(út|čt|pá|śr)(?![\p{L}\d])/giu;

/** Words before a day that belong to it. The ones for "next" skip today. */
const LEAD = "v|ve|na|w|we|od|від|от|v tento|v tuto|tento|tuto|tenhle|tuhle|toto|w ten|w tę|ten|tę|w najbliższy|w najbliższą|в|у|во|на|във|цю|цей|цієї|този|тази|on|this";
const NEXT = "nast\\.?|w nast\\.?|příšt\\.|příští|v příští|přístí|w przyszły|w przyszłą|przyszły|przyszłą|przyszła|w następny|w następną|następny|następną|наступний|наступну|наступного|наступної|в наступний|в наступну|у наступну|следващия|следващата|следващ|следваща|next|on next";
/** "Until Friday": the day a task is due. */
const UNTIL = "do|до|по|by|until|till";

const EVERY = "každé|každý|každou|každá|w każdy|w każdą|w każde|każdy|każdą|każda|co|кожен|кожну|кожного|кожної|всеки|всяка|every|each";

const TODAY = "dnes|dneska|dzisiaj|dziś|сьогодні|днес";
const TOMORROW = "zítra|zejtra|zítřek|jutro|завтра|утре";
const AFTER = "pozítří|pojutrze|післязавтра|вдругиден|day after tomorrow";
const YESTERDAY = "včera|wczoraj|вчора|вчера|yesterday";
const BEFORE = "předevčírem|przedwczoraj|позавчора|завчера|day before yesterday";
const WEEKEND = "o víkendu|na víkend|v víkend|o vikend|víkend|víkendu|w weekend|na weekend|weekend|weekendu|на вихідних|на вихідні|вихідні|вихідних|уикенда|през уикенда|уикенд";
const NEXT_WEEK = "příští týd\\.?|v příštím týd\\.?|w przyszłym tyg\\.?|przyszły tydz\\.?|w nast\\.? tyg\\.?|příští týden|v příštím týdnu|w przyszłym tygodniu|w następnym tygodniu|przyszły tydzień|наступного тижня|следващата седмица|през следващата седмица|next week";
const THIS_WEEK = "tento týden|tenhle týden|v tomto týdnu|w tym tygodniu|цього тижня|тази седмица|this week";

const MONTHS: string[] = [
  "ledna|leden|stycznia|styczeń|stycz|січня|січень|януари",
  "února|únor|lutego|luty|лютого|лютий|февруари",
  "března|březen|marca|marzec|березня|березень|март",
  "dubna|duben|kwietnia|kwiecień|квітня|квітень|април",
  "května|květen|maja|maj|травня|травень|май",
  "června|červen|czerwca|czerwiec|червня|червень|юни",
  "července|červenec|lipca|lipiec|липня|липень|юли",
  "srpna|srpen|sierpnia|sierpień|серпня|серпень|август",
  "září|września|wrzesień|вересня|вересень|септември",
  "října|říjen|października|październik|жовтня|жовтень|октомври",
  "listopadu|listopad|listopada|ноември|листопада",
  "prosince|prosinec|grudnia|grudzień|грудня|грудень|декември",
];

const REPEATS: [string, NonNullable<When["repeat"]>][] = [
  ["každý den|denně|codziennie|co dzień|każdego dnia|щодня|кожен день|кожного дня|всеки ден|ежедневно", "day"],
  ["každý druhý týden|každé dva týdny|každých 14 dní|obtýden|ob týden|jednou za 14 dní|co dwa tygodnie|co 2 tygodnie|co drugi tydzień|кожні два тижні|кожні 2 тижні|на всеки две седмици", "2week"],
  ["každý týden|týdně|co tydzień|każdego tygodnia|raz w tygodniu|щотижня|кожен тиждень|всяка седмица", "week"],
  ["každý měsíc|měsíčně|co miesiąc|miesięcznie|każdego miesiąca|щомісяця|кожен місяць|всеки месец", "month"],
];
const EN_MONTHS = ["jan january", "feb february", "mar march", "apr april", "may", "jun june", "jul july", "aug august", "sep sept september", "oct october", "nov november", "dec december"].map((m) => m.split(" "));
/** Every month by its name, for "19-21 Feb". */
export const MONTH_NAME = [...MONTHS, "jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december"].map(fold).join("|");
/** "In March": the form the name takes after v, w, у. */
const IN_MONTHS = ["lednu|styczniu|січні", "unoru|lutym|лютому", "breznu|marcu|березні", "dubnu|kwietniu|квітні", "kvetnu|maju|травні", "cervnu|czerwcu|червні", "cervenci|lipcu|липні", "srpnu|sierpniu|серпні", "zari|wrzesniu|вересні", "rijnu|pazdzierniku|жовтні", "listopadu|listopadzie|листопаді", "prosinci|grudniu|грудні"].map(fold);
/** Which month a name of it is, 1 to 12. */
export const monthOf = (name: string): number => MONTHS.findIndex((m, i) => [...fold(m).split("|"), ...EN_MONTHS[i], ...IN_MONTHS[i].split("|")].includes(name)) + 1;
const SOME_DAY = new RegExp(String.raw`(?<![\p{L}\d])(?:(in|during|sometime in|v|ve|w|we|у|в|през)|(before|przed|pred|перед|преди)|(by the end of|end of|do konce|koncem|do konca|pod koniec|до кінця|до края на))\s+(${MONTH_NAME}|${IN_MONTHS.join("|")})(?![\p{L}\d])`, "u");
/** "Gig in March": some day of it. "Before March", "by the end of February": the last day there is. */
export function monthIn(f: string, today: string): { start: number; end: number; date: string; within?: number } | undefined {
  const m = SOME_DAY.exec(f), mo = m ? monthOf(m[4]) : 0;
  if (!m || !mo || /^\s+\d/.test(f.slice(m.index + m[0].length))) return undefined;
  const span = { start: m.index, end: m.index + m[0].length };
  const [y, now] = today.split("-").map(Number), year = mo < now || (m[2] && mo === now) ? y + 1 : y;
  const last = new Date(Date.UTC(year, mo, 0)).toISOString().slice(0, 10), first = `${last.slice(0, 7)}-01`;
  if (m[2]) return { ...span, date: plusDays(first, -1) };
  if (m[3]) return { ...span, date: last };
  const date = first < today ? today : first;
  return { ...span, date, within: Number(last.slice(8)) - Number(date.slice(8)) + 1 };
}
const UK_EVERY = ["щонеділі", "щопонеділка", "щовівторка", "щосереди", "щочетверга", "щоп'ятниці", "щосуботи"];

/** Hours as words: "v sedm", "o siódmej", "půl osmé", "wpół do ósmej". */
const HOURS: string[] = [
  "", "jednu|jedna|jedné|první|pierwszej|pierwsza|першій|един", "dvě|dvou|druhé|drugiej|druga|другій|два", "tři|tří|třetí|trzeciej|trzecia|третій|три",
  "čtyři|čtyř|čtvrté|czwartej|czwarta|четвертій|четири", "pět|páté|piątej|piąta|п'ятій|пет", "šest|šesté|szóstej|szósta|шостій|шест",
  "sedm|sedmé|siódmej|siódma|сьомій|седем", "osm|osmé|ósmej|ósma|восьмій|осем", "devět|deváté|dziewiątej|dziewiąta|дев'ятій|девет",
  "deset|desáté|dziesiątej|dziesiąta|десятій|десет", "jedenáct|jedenácté|jedenastej|jedenasta|одинадцятій|единадесет",
  "dvanáct|dvanácté|dwunastej|dwunasta|дванадцятій|дванадесет", "třináct|trzynastej|trzynasta", "čtrnáct|czternastej|czternasta",
  "patnáct|piętnastej|piętnasta", "šestnáct|szesnastej|szesnasta", "sedmnáct|siedemnastej|siedemnasta", "osmnáct|osiemnastej|osiemnasta",
  "devatenáct|dziewiętnastej|dziewiętnasta", "dvacet|dwudziestej|dwudziesta",
];
const HOUR_WORD = HOURS.slice(1).map(fold).join("|");
const hourOf = (w: string): number | undefined => {
  if (/^\d{1,2}$/.test(w)) return Number(w) <= 24 ? Number(w) % 24 : undefined;
  const h = HOURS.findIndex((x, i) => i > 0 && fold(x).split("|").includes(w));
  return h > 0 ? h : undefined;
};

const PARTS: [string, Part][] = [
  ["dopoledne|ráno|v ráno|nad ránem|rano|z rana|przed południem|вранці|зранку|сутринта|сутрин|in the morning|this morning|morning", "morning"],
  ["odpoledne|po obědě|po południu|popołudniu|popo|після обіду|вдень|следобед|in the afternoon|this afternoon|afternoon", "afternoon"],
  ["v poledne|přes poledne|w południe|опівдні|на обяд", "midday"],
  ["dnes večer|večer|navečer|na večer|v noci|wieczorem|wieczór|w nocy|ввечері|увечері|вечером|вечерта|вечер|in the evening|this evening|evening", "evening"],
];
export const PART_HOURS: Record<Part, [string, string]> = { morning: ["09:00", "11:00"], midday: ["12:00", "13:00"], afternoon: ["15:00", "17:00"], evening: ["19:00", "21:00"] };

const pad = (n: number) => String(n).padStart(2, "0");
const at = (min: number) => `${pad(Math.floor(min / 60) % 24)}:${pad(Math.round(min) % 60)}`;

/** A bare "v 7" is the evening unless the line says morning; 8 and later is what it says. */
const bare = (min: number, part: Part | undefined, evening: boolean) => {
  const h = min / 60;
  if (part === "morning") return min;
  if (h < 12 && h > 0 && (part === "evening" || part === "afternoon")) return min + 720;
  if (h > 0 && h < 8) return min + 720;
  return evening && h >= 8 && h < 12 ? min + 720 : min;
};

/** The next time that day of the month comes; today counts. */
export function nextDayOfMonth(today: string, day: number): string | undefined {
  if (day < 1 || day > 31) return undefined;
  const [y, m, d] = today.split("-").map(Number);
  for (let i = day >= d ? 0 : 1; i < 4; i++) {
    const t = new Date(Date.UTC(y, m - 1 + i, day));
    if (t.getUTCDate() === day) return t.toISOString().slice(0, 10);
  }
  return undefined;
}

export function dayAndMonth(today: string, d: number, m: number, year?: number): string | undefined {
  const [y] = today.split("-").map(Number);
  for (const yy of year ? [year] : [y, y + 1]) {
    const t = new Date(Date.UTC(yy, m - 1, d));
    if (t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return undefined;
    const iso = t.toISOString().slice(0, 10);
    if (year || iso >= today) return iso;
  }
  return undefined;
}

const TIME = String.raw`(\d{1,2})(?:[:.](\d{2}))?`;
const RANGE = [
  new RegExp(String.raw`${A}(?:od|z|від|от|mezi|między|from|between)\s+${TIME}\s*(?:h|hod|hodin)?\s*(?:do|a|i|до|-|–|to|till|until|and)\s*${TIME}(?:\s*(?:h|hod|hodin|ч|часа|год))?${Z}`.replace("między", fold("między")), "u"),
  new RegExp(String.raw`${A}${TIME}\s*[-–]\s*${TIME}(?:\s*(?:h|hod|hodin|ч|часа|год))?${Z}`, "u"),
];
const AT = fold("v|ve|o|na|kolem|okolo|asi v|asi o|od|ok|około|koło|około|po|о|об|в|във|към|около|at|around|from|after");
const SINGLE = [
  // "v 18", "o 18:30", "ve 20 h"
  new RegExp(String.raw`${A}(?:${AT})\s+${TIME}\s*(?:hodin|hod|h|godz|год|ч|часа)?\.?(?![\p{L}\d:]|[.,]\d|\s?(?:%|kc|kč|zl|€|eur|£|\$))`, "gu"),
  // "18 hodin", "18h", "godz. 18"
  new RegExp(String.raw`${A}(?:godz\.?|o godz\.?|в)\s*${TIME}${Z}`, "gu"),
  new RegExp(String.raw`${A}${TIME}\s*(?:hodin|hod|h|часа|ч|год)\.?${Z}`, "gu"),
];
const WORDED = new RegExp(String.raw`${A}(?:v|ve|o|na|kolem|kolo|okolo|о|об|в)\s+(${HOUR_WORD})(?:\s+hodin)?${Z}`, "u");
const HALF = new RegExp(String.raw`${A}(?:v\s+|o\s+|na\s+)?(?:pul|wpol do|pol do|о пів на|пів на)\s+(${HOUR_WORD}|\d{1,2})${Z}`, "u");
const QUARTER_TO_NEXT = new RegExp(String.raw`${A}(?:ve?\s+)?(ctvrt|tri ctvrte|trictvrte|3\/4)\s+na\s+(${HOUR_WORD}|\d{1,2})${Z}`, "u");
const QUARTER_PL = new RegExp(String.raw`${A}(?:o\s+)?(kwadrans po|za kwadrans)\s+(${HOUR_WORD}|\d{1,2})${Z}`, "u");
const PART_AFTER = new RegExp(String.raw`${A}(?:(?:v|ve|o|at|k|ke|na|kolem|okolo|около|о|об|в|у)\s+)?(\d{1,2})(?:[:.](\d{2}))?\s+(rano|vecer|vecera|wieczorem|dopoledne|odpoledne|po poludniu|вранці|вечора|вечерта|сутринта)${Z}`, "u");

const COUNTS = ["", "jeden|jedna|один|една|един|one|a|an", "dva|dve|dwa|dwie|два|дві|две|two", "tri|trzy|три|three", "ctyri|cztery|чотири|четири|four", "pet|piec|п'ять|пет|five", "sest|szesc|шість|шест|six"].map(fold);
const countOf = (w: string | undefined) => (!w ? 1 : /^\d+$/.test(w) ? Number(w) : Math.max(1, COUNTS.findIndex((x, i) => i > 0 && x.split("|").includes(w))));
const COUNT = String.raw`(\d{1,2}|${COUNTS.slice(1).join("|")})\s+`;
const LATER = new RegExp(String.raw`${A}(?:(?:za|через|след)\s+(?:${COUNT})?(den|dny|dni|dnu|днів|дні|день|ден|дни|tyden|tydny|tydnu|tydzien|tygodnie|tygodni|тиждень|тижні|тижнів|седмица|седмици)|in\s+${COUNT}(days?|weeks?))${Z}`, "u");

const EVENING_WORDS = rx("večeře|večeři|večeří|pivo|piva|kino|kina|film|divadlo|divadla|koncert|hospoda|hospody|párty|party|bar|oslava|drink|kolacja|kolację|kolacji|piwo|teatr|teatru|impreza|imprezy|pub|вечеря|вечерю|кіно|пиво|кино|dinner|supper|drinks|beers?|movies?|cinema|night|concert|gig");

export type WhenContext = { today: string; /** The languages the person is likely to type, the app's own first. */ langs?: readonly WordLang[] };

/** Everything this file knows how to read in the line. First day and first time win; `spans` never overlap. */
export function readWhen(line: string, { today, langs = [] }: WhenContext): When {
  const f = fold(line);
  const spans: Found[] = [];
  const out: When = { spans };
  const free = (a: number, b: number) => !spans.some((s) => a < s.end && b > s.start);
  const take = (kind: Found["kind"], m: RegExpExecArray) => { spans.push({ kind, start: m.index, end: m.index + m[0].length }); };
  const find = (re: RegExp) => { const m = re.exec(f); return m && free(m.index, m.index + m[0].length) ? m : null; };
  const likely = (l: Exclude<WordLang, "en">) => langs.includes(l);

  /* ---- again and again ---- */
  for (const [words, unit] of REPEATS) {
    const m = find(rx(words));
    if (m) { out.repeat = unit; take("repeat", m); break; }
  }
  const dayWords = (["cs", "pl", "uk", "bg"] as const).flatMap((l) => DAYS[l].map((w, wd) => [w, wd] as const));
  if (!out.repeat) {
    const shorts = (["cs", "pl", "uk", "bg"] as const).filter(likely).flatMap((l) => SHORT[l].map((w, wd) => [w, wd] as const));
    for (const [w, wd] of [...dayWords, ...shorts]) {
      const m = find(rx(`(?:${EVERY})\\s+(?:${w})`));
      if (m) { out.repeat = "week"; out.date = nextWeekday(today, wd); take("repeat", m); break; }
    }
    for (let wd = 0; wd < 7 && !out.repeat; wd++) {
      const m = find(rx(UK_EVERY[wd]));
      if (m) { out.repeat = "week"; out.date = nextWeekday(today, wd); take("repeat", m); }
    }
  }

  /* ---- the day ---- */
  const setDay = (m: RegExpExecArray | null, date: string | undefined, within?: number) => {
    if (!m || !date || out.date) return false;
    out.date = date;
    if (within) out.within = within;
    take("day", m);
    return true;
  };
  const lead = `(?:(?:${LEAD}|${UNTIL})\\s+)?`;
  const monday = plusDays(today, (8 - weekdayOf(today)) % 7 || 7);
  if (!out.date) {
    // "za týden", "za 14 dní", "in 2 weeks": counted from today; "za týden v pátek" is a week after that Friday.
    const later = find(LATER);
    if (later) {
      const days = countOf(later[1] ?? later[3]) * (/^(?:t|w|с|т)/.test(later[2] ?? later[4]) ? 7 : 1);
      const wd = days % 7 ? undefined : dayWords.find(([w]) => rx(`(?:${LEAD})\\s+(?:${w})`).test(f.slice(later.index + later[0].length, later.index + later[0].length + 16)));
      if (wd) {
        const m = rx(`(?:${LEAD})\\s+(?:${wd[0]})`).exec(f.slice(later.index + later[0].length));
        if (m && setDay(later, plusDays(nextWeekday(today, wd[1]), days))) spans.push({ kind: "day", start: later.index + later[0].length + m.index, end: later.index + later[0].length + m.index + m[0].length });
      } else setDay(later, plusDays(today, days));
    }
    setDay(find(rx(NEXT_WEEK)), monday, 7);
    setDay(find(rx(THIS_WEEK)), today, ((7 - weekdayOf(today)) % 7) + 1);
    setDay(find(rx(`${lead}(?:${AFTER})`)), plusDays(today, 2));
    setDay(find(rx(BEFORE)), plusDays(today, -2));
    setDay(find(rx(YESTERDAY)), plusDays(today, -1));
    setDay(find(rx(`${lead}(?:${TOMORROW})`)), plusDays(today, 1));
    setDay(find(rx(`${lead}(?:${TODAY})`)), today);
    for (const [w, wd] of dayWords) {
      if (out.date) break;
      const next = find(rx(`(?:${NEXT})\\s+(?:${w})`));
      if (next) {
        // "příští pátek" is Friday of next week; the nearest one is "tento". In English "next Friday" is the next one to come.
        const d = nextWeekday(today, wd);
        setDay(next, /^(?:on )?next/.test(next[0]) ? (d === today ? plusDays(d, 7) : d) : plusDays(monday, (wd + 6) % 7));
        break;
      }
      setDay(find(rx(`${lead}(?:${w})`)), nextWeekday(today, wd));
    }
    if (!out.date) setDay(find(rx(`(?:${NEXT})\\s+(?:weekend|vikend|víkend|вихідні|уикенд)`)), plusDays(nextWeekday(today, 6), weekdayOf(today) === 6 || weekdayOf(today) === 0 ? 0 : 7), 2);
    if (!out.date) setDay(find(rx(WEEKEND)), weekdayOf(today) === 0 ? today : nextWeekday(today, 6), weekdayOf(today) === 0 ? undefined : 2);
  }
  if (!out.date) {
    // "12. ledna", "12 stycznia", "12-go stycznia"
    for (let mo = 0; mo < 12 && !out.date; mo++) {
      const m = find(new RegExp(String.raw`${A}(?:(?:${fold(`${LEAD}|${UNTIL}`)})\s+)?(\d{1,2})(?:\.|-?(?:go|ego|tego|ho|teho|го|ти|ри|ви|ма|ми))?\s*(?:${fold(MONTHS[mo])})(?:\s+(\d{4}))?${Z}`, "u"));
      if (m) setDay(m, dayAndMonth(today, Number(m[1]), mo + 1, m[2] ? Number(m[2]) : undefined));
    }
  }
  if (!out.date) {
    // "12. 1.", "12.1.", "24. 12. 2027": a dot after both, or a space between them, is a date and never an hour.
    const m = find(new RegExp(String.raw`${A}(?:(?:${fold(`${LEAD}|${UNTIL}`)})\s+)?(\d{1,2})\.\s?(\d{1,2})\.(?:\s?(\d{4}))?(?!\d)`, "u"));
    if (m) setDay(m, dayAndMonth(today, Number(m[1]), Number(m[2]), m[3] ? Number(m[3]) : undefined));
  }
  if (!out.date) {
    // Two letters: with the accent always, without it where the language is expected. "po práci" is no Monday.
    for (const m of line.toLowerCase().matchAll(SHORT_ACCENTED)) {
      const w = fold(m[1]), wd = w === "sr" ? 3 : SHORT.cs.map(fold).indexOf(w);
      const start = m.index, before = new RegExp(`(?:(?:${fold(`${LEAD}|${UNTIL}`)})\\s+)$`, "u").exec(f.slice(0, start));
      if (free(start, start + m[1].length)) { out.date = nextWeekday(today, wd); spans.push({ kind: "day", start: before && A && !/[\p{L}\d]/u.test(f[start - before[0].length - 1] ?? "") ? start - before[0].length : start, end: start + m[1].length }); }
      break;
    }
    for (const l of ["cs", "pl", "uk", "bg"] as const) {
      if (out.date || !likely(l)) continue;
      for (let wd = 0; wd < 7 && !out.date; wd++) {
        const m = find(rx(`${lead}(?:${SHORT[l][wd]})\\.?`));
        if (!m) continue;
        const rest = f.slice(m.index + m[0].length).trim();
        const isAWord = l === "cs" && (wd === 0 || wd === 1) && rest !== "" && !/^[\d?!.,]|^(?:v|ve|o|od|vecer|rano|dopoledne|odpoledne)\s/.test(rest) && m.index > 0;
        if (!isAWord) setDay(m, nextWeekday(today, wd));
      }
    }
  }
  if (!out.date) {
    // "12th", "the 12th", "12-go", "12-ho", "12-го"
    for (const m of f.matchAll(new RegExp(String.raw`${A}(?:(?:on|by|until|do|na|до|на)\s+)?(?:the\s+)?(\d{1,2})(?:st|nd|rd|th|-?(?:go|ego|tego|ho|teho|го|ти|ри|ви))(?!\s+(?:${MONTH_NAME})(?![\p{L}\d]))${Z}`, "gu"))) {
      // "80th" is an age.
      if (Number(m[1]) <= 31 && free(m.index, m.index + m[0].length)) { setDay(m as RegExpExecArray, nextDayOfMonth(today, Number(m[1]))); break; }
    }
  }
  if (!out.date) {
    // "12." on its own: a day of the month in Czech and Polish. "do 15." too.
    const m = find(new RegExp(String.raw`${A}(?:(?:${fold(`${LEAD}|${UNTIL}`)})\s+)?(\d{1,2})\.(?=\s|$|[?!,])`, "u"));
    if (m && (likely("cs") || likely("pl") || /\s|^/.test(f[m.index - 1] ?? " "))) setDay(m, nextDayOfMonth(today, Number(m[1])));
  }

  /* ---- the hour ---- */
  const evening = EVENING_WORDS.test(f);
  let part: Part | undefined;
  let partAt: RegExpExecArray | null = null;
  for (const [words, p] of PARTS) {
    const m = find(rx(words));
    // "parents evening" is what it's called.
    if (m && !(m[0] === "evening" && /\p{L}['’]?\s$/u.test(f.slice(0, m.index)))) { part = p; partAt = m; break; }
  }
  const setTime = (m: RegExpExecArray, from: number, to?: number) => {
    out.from = at(from);
    if (to !== undefined) out.to = at(to);
    take("time", m);
    // "v 7 večer": the word said which seven, and goes with it.
    if (partAt && free(partAt.index, partAt.index + partAt[0].length)) take("time", partAt);
  };
  const ok = (h: number, m: number) => h <= 24 && m <= 59;
  for (const re of RANGE) {
    const m = find(re);
    if (!m) continue;
    const [h1, m1, h2, m2] = [Number(m[1]), Number(m[2] ?? 0), Number(m[3]), Number(m[4] ?? 0)];
    const said = !!m[2] || !!m[4] || re === RANGE[0] || (h1 >= 6 && h2 > h1 && h2 <= 24 && (!!out.date || part !== undefined));
    if (!ok(h1, m1) || !ok(h2, m2) || !said) continue;
    const a = m[2] || h1 >= 13 ? h1 * 60 + m1 : bare(h1 * 60 + m1, part, evening && h2 < 13);
    let b = m[4] || h2 >= 13 ? h2 * 60 + m2 : bare(h2 * 60 + m2, part, evening);
    if (b <= a && b + 720 > a && b < 720) b += 720;
    setTime(m, a, b);
    break;
  }
  if (!out.from) {
    const m = find(PART_AFTER);
    if (m && ok(Number(m[1]), Number(m[2] ?? 0))) {
      const p: Part = /rano|dopoledne|вранці|сутринта/.test(m[3]) ? "morning" : /odpoledne|poludniu/.test(m[3]) ? "afternoon" : "evening";
      partAt = null;
      setTime(m, bare(Number(m[1]) * 60 + Number(m[2] ?? 0), p, false));
    }
  }
  if (!out.from) {
    const half = find(HALF), q = find(QUARTER_TO_NEXT), pl = find(QUARTER_PL);
    if (half) { const h = hourOf(half[1]); if (h) setTime(half, bare(h * 60 - 30, part, evening)); }
    else if (q) { const h = hourOf(q[2]); if (h) setTime(q, bare(h * 60 - (q[1] === "ctvrt" ? 45 : 15), part, evening)); }
    else if (pl) { const h = hourOf(pl[2]); if (h) setTime(pl, bare(h * 60 + (pl[1].startsWith("za") ? -15 : 15), part, evening)); }
  }
  if (!out.from) {
    outer: for (const re of SINGLE) {
      for (const m of f.matchAll(re)) {
        const x = m as RegExpExecArray;
        const [h, min] = [Number(x[1]), Number(x[2] ?? 0)];
        // "na 12." is the 12th of the month, "od 5" without a day may be a price list: only real hours, and not a day's number.
        if (!free(x.index, x.index + x[0].length) || !ok(h, min) || /^(?:po|na|from|od|after|около)\s/.test(x[0]) && !x[2] && h < 6) continue;
        setTime(x, x[2] ? (h % 24) * 60 + min : bare(h * 60, part, evening));
        break outer;
      }
    }
  }
  if (!out.from) {
    const m = find(WORDED);
    const h = m && hourOf(m[1]);
    if (m && h) setTime(m, bare(h * 60, part, evening));
  }
  if (!out.from && part && partAt && free(partAt.index, partAt.index + partAt[0].length)) {
    out.part = part;
    take("time", partAt);
  } else if (part && out.from === undefined) out.part = part;
  spans.sort((a, b) => a.start - b.start);
  return out;
}
