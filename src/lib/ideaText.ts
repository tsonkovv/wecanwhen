import { addDays, fmtTimeShort, fmtWeekdayShort, todayISO } from "./dates";
import type { Idea } from "./domain/quickIdeas";
import { activeLang, msg, tr } from "./i18n";

const WORD: Record<NonNullable<Idea["word"]>, string> = { tonight: msg("tonight"), today: msg("today"), tomorrow: msg("tomorrow") };
const OFTEN = { "2w": msg("fortnightly"), month: msg("monthly") } as const;

/** A weekday's short name in the app's language: 0 = Sunday. */
function weekday(dow: number): string {
  const t = todayISO();
  const now = new Date(`${t}T12:00:00`).getDay();
  return fmtWeekdayShort(addDays(t, (dow - now + 7) % 7));
}

/**
 * A quick idea in the person's language (Plamen 2026-12-16: suggestions must make sense, and
 * English chips on a Czech Today don't). A built-in title is translated and the day or time is said
 * the local way, in English too: "20:00", not "8pm", where the rest of the app says so (WCW-252). The
 * line handed to the parser keeps its English "every Tue" / "Fri 8pm" tail, which the parser reads.
 */
export function localIdea(i: Idea, lang = activeLang()): Idea {
  if (!i.title || !i.line.startsWith(i.title) || (lang === "en" && i.at === undefined)) return i;
  const title = i.stock ? tr(i.title) : i.title;
  const line = title + i.line.slice(i.title.length);
  let when = "";
  if (i.at !== undefined) when = `${i.word ? tr(WORD[i.word]) : weekday(new Date(i.at).getDay())} ${fmtTimeShort(i.at)}`;
  else if (i.every !== undefined) when = typeof i.every === "number" ? weekday(i.every) : tr(OFTEN[i.every]);
  return { ...i, title, line, label: when ? `${title} · ${when}` : title };
}
