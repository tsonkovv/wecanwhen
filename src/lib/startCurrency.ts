/**
 * The currency a new person's costs start in: the one rule of WCW-D97, and złoty in Poland where złoty can be picked
 * (Drop it in, WCW-259). What Pro costs doesn't change: prices keep `visitorCurrency`.
 */
import { visitorCurrency } from "./billing";
import { DROP_IT_IN } from "./domain/dropFlag";
import type { Currency } from "./domain/money";

const here = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return undefined; } };

export function startCurrency(lang: string, timeZone: string | undefined = here(), hasZloty = DROP_IT_IN): Currency {
  return hasZloty && lang !== "cs" && (lang === "pl" || timeZone === "Europe/Warsaw") ? "PLN" : visitorCurrency(lang, undefined, timeZone ?? null);
}
