// WCW-208: what the Android home screen widget is told.
process.env.TZ = "Europe/Prague";

import { existsSync, readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { APP_PORT_BOOT } from "./appPort";
import { atLocal, hhmmFromMs, intervalFrom, isoFromMs } from "./dates";
import { FEED_ITEMS, widgetFeed } from "./widgetFeed";
import type { AvailabilityEntry, CalEvent, Space, State } from "./store";

let n = 0;
const free = (memberId: string, day: string): AvailabilityEntry => ({ id: `w${++n}`, spaceId: "s", memberId, status: "free", ...intervalFrom(day, "18:00", "22:00") });
const both = (day: string) => [free("me", day), free("p", day)];
const space: Space = { id: "s", name: "Secret space name", kind: "couple", createdAt: 0, owner: "me", members: [{ id: "me", name: "Me" }, { id: "p", name: "Sam" }] };
const state = (availability: AvailabilityEntry[], events: CalEvent[] = []): State =>
  ({ v: 1, profile: { name: "Me", onboarded: true, currency: "EUR" }, spaces: [space], events, availability, tasks: [], shopping: [], notes: [], polls: [], expenses: [], settlements: [], budgets: [], activity: [], activeSpaceId: null }) as State;
const now = atLocal("2026-12-22", "12:00");
const at = (ms: number) => `${isoFromMs(ms)} ${hhmmFromMs(ms)}`;

describe("widget feed", () => {
  it("lists the next few times in order, so the widget can move on by itself", () => {
    const f = widgetFeed(state([...both("2026-12-25"), ...both("2026-12-23")]), now, "cs");
    expect(f.lang).toBe("cs");
    expect(f.items.map((i) => `${i.kind} ${i.part} ${at(i.start)}`)).toEqual(["free evening 2026-12-23 18:00", "free evening 2026-12-25 18:00"]);
  });
  it("never sends more than a few", () => {
    const days = ["23", "24", "25", "26", "27", "28"].flatMap((d) => both(`2026-12-${d}`));
    expect(widgetFeed(state(days), now, "en").items).toHaveLength(FEED_ITEMS);
  });
  it("sends no titles, names or space names", () => {
    const plan: CalEvent = { id: "e", spaceId: "s", title: "Doctor visit", start: atLocal("2026-12-23", "19:00"), end: atLocal("2026-12-23", "21:00"), allDay: false, note: "private note" };
    const text = JSON.stringify(widgetFeed(state([], [plan]), now, "en"));
    expect(text).toContain('"kind":"plan"');
    expect(text).not.toMatch(/Doctor|private|Secret|Sam/);
  });
  it("is empty when nothing is shared, which clears the widget (signed out, deleted)", () => {
    expect(widgetFeed(state([]), now, "en").items).toEqual([]);
  });
});

describe("app port", () => {
  const boot = () => {
    let handler: (e: unknown) => void = () => {};
    const fired: string[] = [];
    const w: Record<string, unknown> = { location: { origin: "https://wecanwhen.app" }, addEventListener: (_: string, h: (e: unknown) => void) => { handler = h; }, dispatchEvent: (e: { type: string }) => fired.push(e.type), Event: class { constructor(public type: string) {} } };
    w.window = w;
    runInNewContext(APP_PORT_BOOT, w);
    return { w, fired, send: (e: unknown) => handler(e) };
  };
  it("keeps a port that comes from our own origin", () => {
    const b = boot();
    b.send({ origin: "https://wecanwhen.app", ports: ["port"] });
    expect(b.w.__wcwAppPort).toBe("port");
    expect(b.fired).toEqual(["wcw-app-port"]);
  });
  it("ignores ports from other sites and messages without one", () => {
    const b = boot();
    b.send({ origin: "https://js.stripe.com", ports: ["port"] });
    b.send({ origin: "https://wecanwhen.app", ports: [] });
    expect(b.w.__wcwAppPort).toBeUndefined();
  });
});

/** The widget says the same words as Today's countdown, in every language. */
describe("native widget words match the app", () => {
  const dir = "native/android/app/src/main/res";
  const KEYS: Record<string, string> = {
    next_morning: "Next morning together", next_afternoon: "Next afternoon together", next_evening: "Next evening together", next_night: "Next night together",
    next_plan: "Next plan together", free_now: "Free together now", right_now: "Right now", later_today: "Later today", tomorrow: "Tomorrow", all_day: "All day", until: "Until {time}", find_time: "Find time",
  };
  for (const lang of ["en", "cs", "pl", "uk", "bg"]) {
    it(lang, () => {
      const file = `${dir}/values${lang === "en" ? "" : `-${lang}`}/strings.xml`;
      expect(existsSync(file)).toBe(true);
      const xml = readFileSync(file, "utf8");
      const m = lang === "en" ? null : (JSON.parse(readFileSync(`src/lib/i18n/messages/${lang}.json`, "utf8")) as Record<string, string | Record<string, string>>);
      for (const [id, key] of Object.entries(KEYS)) {
        const want = String(m ? m[key] : key).replace("{time}", "%1$s");
        expect(xml, id).toContain(`<string name="${id}">${want}</string>`);
      }
      const plural = (m ? m["In {n} days"] : { one: "In {n} day", other: "In {n} days" }) as Record<string, string>;
      for (const [q, text] of Object.entries(plural)) expect(xml).toContain(`<item quantity="${q}">${text.replace("{n}", "%1$d")}</item>`);
      for (const id of ["empty_line", "widget_description"]) expect(xml).toContain(`<string name="${id}">`);
    });
  }
});
