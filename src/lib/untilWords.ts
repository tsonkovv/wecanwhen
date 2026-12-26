import { untilText } from "./countdown";
import { tr, trn } from "./i18n";

/** "in 2 days", "tomorrow", "in 40 min"… the big line of the countdown. */
export function untilWords(start: number, now: number, today?: string): string {
  const u = untilText(start, now, today);
  switch (u.unit) {
    case "now": return tr("Right now");
    case "min": return trn(u.n, "In {n} minute", "In {n} minutes");
    case "h": return trn(u.n, "In {n} hour", "In {n} hours");
    case "today": return tr("Later today");
    case "tomorrow": return tr("Tomorrow");
    case "days": return trn(u.n, "In {n} day", "In {n} days");
  }
}
