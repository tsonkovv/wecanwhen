import { msg } from "./i18n/msg";
import type { Work } from "./aboutYou";

/**
 * How an empty Timeline starts (WCW-092; Plamen 2026-12-16: "too much text, no sense buttons",
 * it's the first thing on Today). Four plain answers to "When do you work?", each drawn as a
 * tiny week so it reads without words. Weekdays and Nights fill the next four weeks at once
 * (a rotation from src/lib/domain/rotation.ts, with Undo); Shifts opens the rota list in
 * Paint my days, and It varies opens painting, because no one pattern fits those.
 */
export type StartId = "days" | "nights" | "shifts" | "varies";
/** Mon→Sun: W day at work, N night at work, O off, ? some days. */
export type StartChoice = { id: StartId; label: string; hint: string; week: string; rotation?: string; href?: string };

export const START_CHOICES: StartChoice[] = [
  { id: "days", label: msg("Weekdays"), hint: msg("9–17"), week: "WWWWWOO", rotation: "office" },
  { id: "nights", label: msg("Nights"), hint: msg("19–07"), week: "NNNNNOO", rotation: "nights-5" },
  { id: "shifts", label: msg("Shifts"), hint: msg("Pick your rota"), week: "WWNNOOO", href: "/app/paint?open=rota" },
  { id: "varies", label: msg("It varies"), hint: msg("Tap your days"), week: "W?O?WO?", href: "/app/paint" },
];

/** The answer from setup is the one that stands out; with none, weekdays (most people's week). */
export function primaryStart(work: Work | null | undefined): StartId {
  switch (work) {
    case "nights": return "nights";
    case "shifts": return "shifts";
    case "varies": case "none": return "varies";
    default: return "days";
  }
}
