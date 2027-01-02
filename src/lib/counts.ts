import { tr, trn } from "./i18n";

/** Counted nouns for UI copy, so a space of one never reads "1 people" or "split 1 ways". In the app's language. */
export const peopleCount = (n: number) => trn(n, "{n} person", "{n} people");

/** How an expense was shared, as a short phrase: "not split" for one person. */
export const splitWays = (n: number) => (n === 1 ? tr("not split") : trn(n, "split {n} way", "split {n} ways"));
