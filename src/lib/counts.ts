/** Counted nouns for UI copy, so a space of one never reads "1 people" or "split 1 ways". */
export const peopleCount = (n: number) => (n === 1 ? "1 person" : `${n} people`);

/** How an expense was shared, as a short phrase: "not split" for one person. */
export const splitWays = (n: number) => (n === 1 ? "not split" : `split ${n} ways`);
