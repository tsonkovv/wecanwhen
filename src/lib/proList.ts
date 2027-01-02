/**
 * What Pro adds, once, for every screen that lists it (WCW-252). First what it does for the time
 * people have together, then the home, then room. Only what is built and enforced on the server
 * (WCW-010); a feature that is still planned is not a reason to pay today.
 * English keys (msg), shown through tr() so the list follows the app language (WCW-099).
 */
import type { IconName } from "@/components/Icon";
import { PLAN_LIMITS } from "./domain/entitlements";
import { msg, tr } from "./i18n";

export interface ProRow { text: string; icon: IconName; hue: "purple" | "orange" | "green" }

/** The four that answer "when are we both free?". The offers after a kept plan show the first three. */
export const PRO_TIME: readonly ProRow[] = [
  { text: msg("Day by day: the hour you’re all free, nights included"), icon: "clock", hue: "purple" },
  { text: msg("An alert when you’re all free for two hours this week"), icon: "bell", hue: "orange" },
  { text: msg("Before you swap a shift: see what time together you’d lose or gain"), icon: "repeat", hue: "green" },
  { text: msg("The golden hour: when everyone is rested and it is not too late"), icon: "sparkles", hue: "purple" },
];

const PRO_HOME = [
  msg("A shared monthly budget that updates live"),
  msg("To-dos with a time, place, notes or just for you"),
  msg("Alerts for to-dos, long-term reminders and shopping, in your own quiet hours"),
];

/** The whole list of the Pro page. */
export const proIncludes = (): string[] => [
  ...PRO_TIME.map((r) => tr(r.text)),
  ...PRO_HOME.map((t) => tr(t)),
  tr("Up to {pro} people in the space (Free: up to {free})", { pro: PLAN_LIMITS.pro.membersPerSharedSpace, free: PLAN_LIMITS.free.membersPerSharedSpace }),
  tr("Doesn’t count toward your 2 free shared spaces"),
  tr("Arrange Today your way"),
  tr("Ten more profile pictures, printed in gold"),
];

/** What every shared space keeps on Free (same promise as the billing note in ProOffer). */
export const freeIncludes = (): string[] => [
  tr("The hours you’re all free, with sleep after a night shift left out"),
  tr("Polls, plans and who’s in"),
  tr("Shopping, to-dos and splitting costs"),
  tr("Up to {n} people in a shared space", { n: PLAN_LIMITS.free.membersPerSharedSpace }),
  tr("Your personal space, always free"),
];
