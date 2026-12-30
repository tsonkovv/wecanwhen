/**
 * Since when this phone has shown the answers to what I asked (Drop it in, WCW-259): an answer that comes after five days
 * is still news. Which times that a plan took I was already put down as coming for. And the times I offered that several
 * have to say yes to, until the plan has moved (`askOffer`). On this device only.
 */
import type { AskView } from "./domain/asks";

const KEY = "wcw-asks-seen-v1", OFFERS = "wcw-offers-v1";
/** Per question: the answers as they were shown, and since when; 1 at the end: that time was taken and I'm in. */
type Seen = Record<string, [said: string, at: number, taken?: 1]>;

function read(): Seen {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Seen) : {};
  } catch { return {}; }
}
function write(v: Seen) {
  try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* new again next time */ }
}
const saidText = (v: AskView) => Object.entries(v.said).map((x) => x.join(":")).sort().join(" ");

export function readSeen() {
  const seen = read();
  return {
    at: (v: AskView): number | undefined => { const x = seen[v.ask.id]; return Array.isArray(x) && x[0] && x[0] === saidText(v) ? x[1] : undefined; },
    taken: (id: string): boolean => seen[id]?.[2] === 1,
  };
}
/** `shown`: my questions on the card. `all`: every question there is; the rest is forgotten. */
export function noteSeen(shown: readonly AskView[], all: readonly string[], now: number) {
  const was = read(), next: Seen = Object.fromEntries(Object.entries(was).filter(([id]) => all.includes(id)));
  for (const v of shown) {
    const said = saidText(v);
    if (next[v.ask.id]?.[0] !== said) next[v.ask.id] = [said, now, ...(next[v.ask.id]?.[2] ? [1 as const] : [])] as Seen[string];
  }
  if (JSON.stringify(was) !== JSON.stringify(next)) write(next);
}
export function noteTaken(id: string) {
  const was = read();
  write({ ...was, [id]: [was[id]?.[0] ?? "", was[id]?.[1] ?? 0, 1] });
}

export interface Hours { start: number; end: number }
/** By question: where the plan stood when I asked, and where it would go. */
export type Offers = Record<string, { was: Hours; to: Hours }>;
const isHours = (v: unknown): v is Hours => !!v && typeof v === "object" && typeof (v as Hours).start === "number" && typeof (v as Hours).end === "number";
export function readOffers(): Offers {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(OFFERS) ?? "null");
    return v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v as Offers).filter(([, o]) => isHours(o?.was) && isHours(o?.to))) : {};
  } catch { return {}; }
}
export function noteOffers(v: Offers) {
  try { if (Object.keys(v).length) localStorage.setItem(OFFERS, JSON.stringify(v)); else localStorage.removeItem(OFFERS); } catch { /* then the last yes has to move the plan */ }
}
export const hasOffers = () => Object.keys(readOffers()).length > 0;

export function forgetAskSeen() {
  try { localStorage.removeItem(KEY); localStorage.removeItem(OFFERS); } catch { /* nothing kept */ }
}
