/**
 * How one screen follows another (WCW-219), so the motion between them says where you went.
 * A tab changes in place, something you open comes in from the side, and going back up
 * returns the way it came. Pure: PageTransition puts the answer on <html data-move>, and
 * globals.css draws it.
 */
export type ScreenMove = "tab" | "push" | "pop";

/** The four tabs: the top of everything else. */
const TABS = ["/app", "/app/calendar", "/app/spaces", "/app/you"];

/** Every other screen: the tab it lives under, and how many steps in it is. */
const UNDER: Record<string, readonly [tab: string, steps: number]> = {
  "/app/find-time": ["/app/calendar", 1],
  "/app/paint": ["/app/calendar", 2],
  "/app/import": ["/app/calendar", 2],
  "/app/space": ["/app/spaces", 1],
  "/app/meals": ["/app/spaces", 2],
  "/app/settings": ["/app/you", 1],
  "/app/pro": ["/app/you", 1],
  "/app/install": ["/app/you", 1],
  "/app/notifications": ["/app/you", 2],
  "/app/tips": ["/app/you", 2],
  "/app/help": ["/app/you", 2],
  "/app/gift": ["/app/you", 2],
};

function place(path: string): readonly [tab: string | null, steps: number] {
  const p = path.replace(/\/+$/, "");
  // A screen not listed here still opens like one: from the side.
  return TABS.includes(p) ? [p, 0] : (UNDER[p] ?? [null, 1]);
}

export const isTab = (path: string) => TABS.includes(path);
/** The tab a screen lives under: the one lit in the tab bar, and the way back when there is no other. */
export const homeOf = (path: string) => place(path)[0] ?? TABS[0];

export function screenMove(from: string, to: string): ScreenMove {
  const [fromTab, fromSteps] = place(from);
  const [toTab, toSteps] = place(to);
  const up = fromTab === toTab && toSteps < fromSteps;
  if (up) return "pop";
  return toSteps === 0 ? "tab" : "push";
}
