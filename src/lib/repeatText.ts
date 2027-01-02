import type { Repeat } from "./domain/repeat";
import { tr, trn } from "./i18n";

/**
 * A repeat rule in the app's language (WCW-099). The domain's repeatLabel and
 * repeatShort stay English for logic and tests; screens show these.
 */
export function repeatText(r: Pick<Repeat, "every" | "interval">): string {
  const n = r.interval;
  if (r.every === "day") return n === 1 ? tr("Every day") : trn(n, "Every {n} day", "Every {n} days");
  if (r.every === "week") return n === 1 ? tr("Every week") : trn(n, "Every {n} week", "Every {n} weeks");
  if (n % 12 === 0) return n === 12 ? tr("Every year") : trn(n / 12, "Every {n} year", "Every {n} years");
  return n === 1 ? tr("Every month") : trn(n, "Every {n} month", "Every {n} months");
}

/** Short form for list rows: "Daily", "Weekly", "Monthly", "Every 2 weeks". */
export function repeatShortText(r: Pick<Repeat, "every" | "interval">): string {
  if (r.interval !== 1) return repeatText(r);
  return r.every === "day" ? tr("Daily") : r.every === "week" ? tr("Weekly") : tr("Monthly");
}
