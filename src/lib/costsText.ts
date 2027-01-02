/** Words for costs without the debt talk (WCW-217): shared by the form, the Costs tab and Today. */
import { formatLocale, msg, tr, trc } from "./i18n";
import { FORMER_MEMBER, ME, type State } from "./store";

/** Balances count every cost not settled yet; the budget counts this month only. Say so where both show. */
export const BALANCE_SCOPE = msg("Everything not settled yet, from any month.");
export const personName = (s: State, id: string) => (id === ME ? trc("person", "Me") : s.spaces.flatMap((x) => x.members).find((m) => m.id === id)?.name ?? FORMER_MEMBER);
/** "Alex, Robin and Sam", the way the app's language joins a list. */
export const nameList = (names: string[]) => new Intl.ListFormat(formatLocale(), { type: "conjunction" }).format(names);
export const turnText = (s: State, id: string) => (id === ME ? tr("This one could be yours") : tr("{name} might like to get this one", { name: personName(s, id) }));
