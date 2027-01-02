/** What this device has answered about costs (WCW-217): plans that cost nothing, thank-yous put aside. Never synced. */
const read = (key: string): string[] => { try { const v = JSON.parse(localStorage.getItem(key) ?? "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string") : []; } catch { return []; } };
const add = (key: string, id: string): string[] => { const next = [...read(key).filter((x) => x !== id), id].slice(-50); try { localStorage.setItem(key, JSON.stringify(next)); } catch {} return next; };
const FREE = "wcw-cost-skip", LATER = "wcw-thanks-skip";
export const loadSkippedCosts = () => read(FREE);
export const skipCost = (planId: string) => add(FREE, planId);
export const loadSkippedThanks = () => read(LATER);
export const skipThanks = (costId: string) => add(LATER, costId);
