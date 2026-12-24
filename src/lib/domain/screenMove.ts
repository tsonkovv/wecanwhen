/**
 * How one screen follows another (WCW-219), so the motion between them says where you went.
 * A tab changes in place, something you open comes in from the side, and going back up
 * returns the way it came. Pure: PageTransition puts the answer on <html data-move>, and
 * globals.css draws it.
 */
export type ScreenMove = "tab" | "push" | "pop";

/** The four tabs: the top of everything else. */
const TABS = ["/app", "/app/calendar", "/app/spaces", "/app/budget"];

/** Every other screen: the one it opens from. Your profile and settings are behind the button on Today (WCW-223). */
const UNDER: Record<string, string> = {
  "/app/find-time": "/app/calendar",
  "/app/paint": "/app/calendar",
  "/app/import": "/app/calendar",
  "/app/reminders": "/app/calendar",
  "/app/space": "/app/spaces",
  "/app/meals": "/app/spaces",
  "/app/you": "/app",
  "/app/settings": "/app/you",
  "/app/pro": "/app/you",
  "/app/install": "/app/you",
  "/app/notifications": "/app/you",
  "/app/tips": "/app/you",
  "/app/help": "/app/you",
  "/app/gift": "/app/you",
};
/** These also open from a screen beside them, so they count as one step further in than that one. */
const DEEPER = ["/app/paint", "/app/import", "/app/meals", "/app/notifications", "/app/tips", "/app/help", "/app/gift"];

const clean = (path: string) => path.replace(/\/+$/, "");

function place(path: string): readonly [tab: string | null, steps: number] {
  const p = clean(path);
  if (TABS.includes(p)) return [p, 0];
  // A screen not listed here still opens like one: from the side.
  if (!UNDER[p]) return [null, 1];
  const [tab, steps] = place(UNDER[p]);
  return [tab, steps + (DEEPER.includes(p) ? 2 : 1)];
}

export const isTab = (path: string) => TABS.includes(path);
/** The tab a screen lives under: the one lit in the tab bar. */
export const homeOf = (path: string) => place(path)[0] ?? TABS[0];
/** One screen up: the way back when you didn't come from anywhere (a link, a reload). */
export const upFrom = (path: string) => UNDER[clean(path)] ?? homeOf(path);

export function screenMove(from: string, to: string): ScreenMove {
  const [fromTab, fromSteps] = place(from);
  const [toTab, toSteps] = place(to);
  const up = fromTab === toTab && toSteps < fromSteps;
  if (up) return "pop";
  return toSteps === 0 ? "tab" : "push";
}
