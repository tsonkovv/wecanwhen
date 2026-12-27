import { createElement, Fragment, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { followsReader } from "../domain/funnelCount";
import { getPrefs } from "../prefs";

/**
 * App languages (WCW-099, WCW-D83). English text is the key: a screen writes
 * `tr("Settings")` and gets the active language's version, or the English when a
 * string has no translation yet. Each language lives in its own file under
 * ./messages and is fetched only by people who use it, so English pays nothing, and
 * by a website page only once it has loaded.
 *
 * Writing UI text:
 * - `tr("Synced at {time}", { time })` for text, with {placeholders}.
 * - `trn(count, "{n} person", "{n} people")` when a number changes the words:
 *   Czech, Polish and Ukrainian have three or four forms where English has two,
 *   chosen by Intl.PluralRules. The English plural ("other") form is the key.
 * - `trNode("Tap {add} to start", { add: <b>Add</b> })` when a placeholder is an element.
 * - `trc("person", "You")` when one English word needs two translations (the
 *   "You" tab is "Já" in Czech, "You" as a person's name is "Ty"). Key: "person|You".
 * - `msg("Plum")` marks text kept in a data list (labels, options) and translated
 *   where it's shown with `tr(label)`; it returns the text unchanged.
 * In components use `const { tr, trn, trNode } = useI18n()`, which re-renders on a
 * language change and is safe during hydration. Plain `tr`/`trn` read the active
 * language and suit code outside React (toasts, lib helpers).
 * Keys must be plain string literals (no `${}`), so `npm run i18n` can find them.
 */

export const LANGUAGES = [
  { id: "en", name: "English", tag: "en-GB" },
  { id: "cs", name: "Čeština", tag: "cs-CZ" },
  { id: "pl", name: "Polski", tag: "pl-PL" },
  { id: "uk", name: "Українська", tag: "uk-UA" },
  // Astryx ships no Bulgarian catalog yet: its own control labels stay English (WCW-099).
  { id: "bg", name: "Български", tag: "bg-BG" },
] as const;
export type Lang = (typeof LANGUAGES)[number]["id"];
export type LangChoice = "auto" | Lang;
export const LANG_IDS = LANGUAGES.map((l) => l.id) as Lang[];

/**
 * Languages whose every app screen is translated. Only these are chosen
 * automatically from the phone's language; the rest can be picked in Settings
 * and show "partly translated" until they join this list.
 */
export const COMPLETE: readonly Lang[] = ["en", "cs", "pl", "uk", "bg"];

export type PluralForms = Partial<Record<Intl.LDMLPluralRule, string>>;
export type Messages = Record<string, string | PluralForms>;
export type Vars = Record<string, string | number>;

type Loaded = { messages: Messages; astryx: unknown };
const loaders: Record<Exclude<Lang, "en">, () => Promise<Loaded>> = {
  cs: () => Promise.all([import("./messages/cs.json"), import("@astryxdesign/core/locales/cs-CZ.generated.js")]).then(([m, a]) => ({ messages: m.default as Messages, astryx: a.default })),
  pl: () => Promise.all([import("./messages/pl.json"), import("@astryxdesign/core/locales/pl-PL.generated.js")]).then(([m, a]) => ({ messages: m.default as Messages, astryx: a.default })),
  uk: () => Promise.all([import("./messages/uk.json"), import("@astryxdesign/core/locales/uk-UA.generated.js")]).then(([m, a]) => ({ messages: m.default as Messages, astryx: a.default })),
  bg: () => Promise.all([import("./messages/bg.json"), import("./astryx-bg")]).then(([m, a]) => ({ messages: m.default as Messages, astryx: a.astryxBg })),
};

const loaded = new Map<Lang, Loaded>([["en", { messages: {}, astryx: null }]]);
const failed = new Set<Lang>();
const pending = new Map<Lang, Promise<void>>();
/** The language on screen: always one whose file has arrived. */
let active: Lang = "en";
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** The phone's languages, most preferred first. */
const phoneLanguages = (): readonly string[] => {
  if (typeof navigator === "undefined") return [];
  const all = navigator.languages?.length ? navigator.languages : [navigator.language];
  return all.filter((t): t is string => typeof t === "string" && t.length > 0);
};

const base = (tag: string) => tag.toLowerCase().split(/[-_]/)[0];

/** "auto": the first of the phone's languages we have in full, else English. */
export function langFromPhone(tags: readonly string[] = phoneLanguages(), complete: readonly Lang[] = COMPLETE): Lang {
  for (const t of tags) {
    const b = base(t) as Lang;
    // Ukrainians often run phones in Russian; we don't guess that, English stays.
    if (complete.includes(b)) return b;
  }
  return "en";
}

/** The language the person wants now (Settings choice, or the phone's). */
export function wantedLang(choice: LangChoice = getPrefs().language): Lang {
  return choice === "auto" ? langFromPhone() : choice;
}

function load(lang: Lang): Promise<void> {
  if (loaded.has(lang) || failed.has(lang)) return Promise.resolve();
  let p = pending.get(lang);
  if (!p) {
    p = loaders[lang as Exclude<Lang, "en">]().then(
      (l) => { loaded.set(lang, l); },
      () => { failed.add(lang); }, // offline before the file was ever fetched: English this time
    ).finally(() => pending.delete(lang));
    pending.set(lang, p);
  }
  return p;
}

/** Bring the screen to the wanted language, fetching its file first. */
export function syncLang(): Promise<void> {
  const want = wantedLang();
  if (want === active) return Promise.resolve();
  return load(want).then(() => {
    if (wantedLang() !== want) return;
    const next = loaded.has(want) ? want : "en";
    if (next === active) { emit(); return; }
    active = next;
    if (inReadersLanguage()) document.documentElement.lang = next;
    emit();
  });
}

/** The app, /t and /vote speak the reader's language; a website page keeps its own, whatever the phone's is. */
const inReadersLanguage = () => typeof window !== "undefined" && !!window.location && followsReader(window.location.pathname);

let started = false;
/** Fetches the reader's language and follows their choice from then on. */
function start() {
  if (started || typeof window === "undefined" || typeof window.addEventListener !== "function") return;
  started = true;
  void syncLang();
  const again = () => { void syncLang(); emit(); };
  window.addEventListener("wcw-prefs-change", again);
  window.addEventListener("languagechange", again);
  window.addEventListener("storage", (e) => { if (e.key === "wcw-prefs" || e.key === null) again(); });
}
/**
 * A website page shows nothing of the app's texts, so they no longer hold up its first view (WCW-252). They
 * come once the page has loaded and the phone is idle: its main button leads to /t, which speaks the reader's
 * language from its first word. A phone that saves data fetches them on the way there.
 */
function startLater() {
  if (typeof window === "undefined" || typeof document === "undefined" || typeof window.addEventListener !== "function") return;
  if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
  const idle = () => { if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(start, { timeout: 4000 }); else window.setTimeout(start, 1500); };
  if (document.readyState === "complete") idle(); else window.addEventListener("load", idle, { once: true });
}
// Straight away while the app boots: the planner waits for it (useLangReady).
if (inReadersLanguage()) start(); else startLater();

const subscribe = (cb: () => void) => { start(); listeners.add(cb); return () => { listeners.delete(cb); }; };

export const activeLang = (): Lang => active;

/** Address prefix of the pages built per language (/cs/t); English has none. */
export const langPath = (lang: Lang) => (lang === "en" ? "" : `/${lang}`);

/**
 * BCP 47 tag for dates, times, numbers and money. The phone's own regional tag when
 * it speaks the active language (en-US keeps 12-hour clocks), else the language's
 * home tag. On the server (prerender) en-GB.
 */
export function formatLocale(lang: Lang = active): string {
  const tags = phoneLanguages();
  const own = tags.find((t) => base(t) === lang);
  if (own) return own;
  return LANGUAGES.find((l) => l.id === lang)!.tag;
}

/**
 * Astryx's own control text (Close, Optional, Clear…) for the active language, and the way its date
 * fields write a day: the same region as the rest of the app. Plain "en" wrote "Wed, Dec 23, 2026"
 * in a form whose other dates read "Wed 23 Dec" (WCW-220).
 */
export const astryxCatalog = (lang: Lang = active) => ({ locale: formatLocale(lang), catalog: loaded.get(lang)?.astryx });

/** Fills the holes. A date that ends in a full stop ("31. 12.", "2027 г.") doesn't get the sentence's as well. */
const fill = (s: string, vars?: Vars) =>
  vars ? s.replace(/\{(\w+)\}(\.(?!\.))?/g, (m, k: string, stop = "") => {
    if (!(k in vars)) return m;
    const v = String(vars[k]);
    return v + (v.endsWith(".") ? "" : stop);
  }) : s;

const rulesCache = new Map<string, Intl.PluralRules>();
const rules = (lang: Lang) => {
  let r = rulesCache.get(lang);
  if (!r) rulesCache.set(lang, (r = new Intl.PluralRules(lang)));
  return r;
};

export interface Translator {
  lang: Lang;
  tr: (text: string, vars?: Vars) => string;
  trn: (count: number, one: string, other: string, vars?: Vars) => string;
  trNode: (text: string, parts: Record<string, ReactNode>) => ReactNode;
  trc: (context: string, text: string, vars?: Vars) => string;
}

export function translator(lang: Lang): Translator {
  const dict = loaded.get(lang)?.messages ?? {};
  const tr = (text: string, vars?: Vars) => {
    const hit = dict[text];
    return fill(typeof hit === "string" && hit ? hit : text, vars);
  };
  const trn = (count: number, one: string, other: string, vars?: Vars) => {
    const all = { n: new Intl.NumberFormat(formatLocale(lang)).format(count), ...vars };
    const hit = dict[other];
    if (hit && typeof hit === "object") {
      const form = hit[rules(lang).select(count)] ?? hit.other;
      if (form) return fill(form, all);
    }
    return fill(new Intl.PluralRules("en").select(count) === "one" ? one : other, all);
  };
  const trNode = (text: string, parts: Record<string, ReactNode>) => {
    const s = tr(text);
    const out: ReactNode[] = [];
    let last = 0;
    for (const m of s.matchAll(/\{(\w+)\}/g)) {
      if (!(m[1] in parts)) continue;
      out.push(s.slice(last, m.index), createElement(Fragment, { key: out.length }, parts[m[1]]));
      last = m.index! + m[0].length;
    }
    out.push(s.slice(last));
    return createElement(Fragment, null, ...out);
  };
  const trc = (context: string, text: string, vars?: Vars) => {
    const hit = dict[`${context}|${text}`];
    return fill(typeof hit === "string" && hit ? hit : text, vars);
  };
  return { lang, tr, trn, trNode, trc };
}

/** Outside React: the active language. */
export const tr: Translator["tr"] = (text, vars) => translator(active).tr(text, vars);
export const trn: Translator["trn"] = (count, one, other, vars) => translator(active).trn(count, one, other, vars);
export const trNode: Translator["trNode"] = (text, parts) => translator(active).trNode(text, parts);
export const trc: Translator["trc"] = (context, text, vars) => translator(active).trc(context, text, vars);
export { msg } from "./msg";

/** "Sam, Noor and Eli" in the active language's way of listing. */
export const list = (items: string[]): string =>
  typeof Intl.ListFormat === "function" ? new Intl.ListFormat(formatLocale(), { type: "conjunction" }).format(items) : items.join(", ");

/** "prosinec" → "Prosinec": month and day names are small in Czech, Polish, Ukrainian and Bulgarian, the start of a heading or a sentence isn't. */
export const capital = (text: string): string => text.charAt(0).toLocaleUpperCase(formatLocale()) + text.slice(1);

/** Translator for components: English while hydrating, then the active language. */
export function useI18n(): Translator {
  const lang = useSyncExternalStore(subscribe, activeLang, () => "en" as Lang);
  return useMemo(() => translator(lang), [lang]);
}

/** False while the wanted language's file is still on its way (the app shows its skeleton). */
export function useLangReady(): boolean {
  return useSyncExternalStore(subscribe, () => wantedLang() === active || failed.has(wantedLang()), () => true);
}

const onChoice = (cb: () => void) => {
  const events = ["wcw-prefs-change", "languagechange", "storage"];
  events.forEach((e) => window.addEventListener(e, cb));
  return () => events.forEach((e) => window.removeEventListener(e, cb));
};
/**
 * For the few words the root layout can show on every page, which come with the page in all languages: a page
 * under /cs is Czech, everywhere else they speak the reader's language, also beside an English legal text.
 */
export function usePageLang(pathname: string): Lang {
  const own = followsReader(pathname) ? undefined : LANG_IDS.find((l) => l === pathname.split("/")[1]);
  return useSyncExternalStore(onChoice, () => own ?? wantedLang(), () => "en" as Lang);
}
