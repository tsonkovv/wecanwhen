import { msg } from "./i18n/msg";
import type { Work } from "./aboutYou";

/**
 * What an empty Timeline offers (WCW-092, then Plamen 2026-12-16: "suggestions to make more
 * sense"). The setup question "When do you work?" already told us the person's week, so the
 * card offers the patterns that fit it, not office hours to a night nurse. Each pattern is a
 * rotation from src/lib/domain/rotation.ts; a tap fills the next four weeks, with Undo.
 */
export type Start = { label: string; /** in the toast: "{name}: the next four weeks are filled in" */ name: string; rotation: string };
export type Starts = { hint: string; starts: Start[]; /** the way out: always last, goes to Paint my days */ other: string };

const OFFICE: Start = { label: msg("Mon–Fri, 9–17"), name: msg("Mon–Fri, 9–17"), rotation: "office" };
const NIGHTS: Start = { label: msg("Nights, Mon–Fri"), name: msg("Nights, Mon–Fri"), rotation: "nights-5" };
const DAYS_44: Start = { label: msg("4 days on, 4 off"), name: msg("4 days on, 4 off"), rotation: "4on4off-day" };
const NIGHTS_44: Start = { label: msg("4 nights on, 4 off"), name: msg("4 nights on, 4 off"), rotation: "4on4off-night" };
const H24: Start = { label: msg("24 h on, 48 off"), name: msg("24 h on, 48 off"), rotation: "24-48" };

const ASK = msg("When do you work? Tap your usual week and the next four weeks fill in, so Find time knows when you’re busy.");
const ROTA = msg("Which rota do you work? Tap it and the next four weeks fill in from today. You can move the start in Paint my days.");

export function timelineStarts(work: Work | null | undefined): Starts {
  switch (work) {
    case "days": return { hint: ASK, starts: [OFFICE], other: msg("Other hours") };
    case "shifts": return { hint: ROTA, starts: [DAYS_44, NIGHTS_44, H24], other: msg("Another rota") };
    case "nights": return { hint: ROTA, starts: [NIGHTS, NIGHTS_44], other: msg("Another rota") };
    // No pattern fits hours that change or no job: painting the days is the honest offer.
    case "varies": return { hint: msg("Your hours change, so paint the days you work. A week takes about a minute."), starts: [], other: msg("Paint this week") };
    case "none": return { hint: msg("Paint when you’re usually busy, and Find time shows when you and the others are free."), starts: [], other: msg("Paint my days") };
    default: return { hint: ASK, starts: [OFFICE, NIGHTS, DAYS_44], other: msg("Something else") };
  }
}
