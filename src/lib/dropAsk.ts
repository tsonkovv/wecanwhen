/**
 * Whether the card asks the others about a new thing (Drop it in, WCW-259). On, until somebody turns it off for a kind:
 * who writes the milk down every day doesn't want to say "no need to ask" every day. On this device only.
 */
import type { DropKind } from "./domain/drop";

const KEY = "wcw-drop-ask-v1";

function read(): Partial<Record<DropKind, boolean>> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch { return {}; }
}
export const asksFor = (kind: DropKind): boolean => read()[kind] !== false;
export function rememberAsk(kind: DropKind, on: boolean) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...read(), [kind]: on })); } catch { /* asked again next time */ }
}
export function forgetAsk() {
  try { localStorage.removeItem(KEY); } catch { /* nothing kept */ }
}
