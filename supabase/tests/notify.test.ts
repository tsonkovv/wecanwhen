/** Push rules (WCW-059, WCW-D66): ../functions/_shared/notify.ts. */
import { describe, expect, it } from "vitest";
import { compose, decide, effectivePrefs, inQuiet, inSleep, localClock, openUrl, safeUrl, SLEEP_AWARE_FREE, type Item, PRO_KINDS } from "../functions/_shared/notify";

const at = (s: string) => new Date(s);
let n = 0;
const item = (p: Partial<Item>): Item => ({
  id: ++n, kind: "plan_soon", space_name: "Flat", subject: "Dinner", detail: "", at: null, url: "/app/calendar",
  due_at: "2026-12-15T15:00:00Z", expires_at: null, ...p,
});
const ctx = (p: Partial<Parameters<typeof decide>[1]> = {}) => ({ now: at("2026-12-15T15:05:00Z"), pro: false, prefs: null, day: null, sent: 0, digestOn: null, ...p });

describe("quiet hours", () => {
  it("wrap midnight", () => {
    expect(inQuiet(23 * 60, "22:00", "08:00")).toBe(true);
    expect(inQuiet(7 * 60 + 59, "22:00", "08:00")).toBe(true);
    expect(inQuiet(8 * 60, "22:00", "08:00")).toBe(false);
    expect(inQuiet(12 * 60, "13:00", "14:00")).toBe(false);
    expect(inQuiet(13 * 60 + 30, "13:00", "14:00")).toBe(true);
    expect(inQuiet(3 * 60, "00:00", "00:00")).toBe(false);
  });
  it("use the person's time zone", () => {
    expect(localClock(at("2026-12-15T21:30:00Z"), "Europe/Prague")).toEqual({ date: "2026-12-15", minutes: 22 * 60 + 30 });
    expect(localClock(at("2026-12-15T23:30:00Z"), "Europe/Prague").date).toBe("2026-12-16");
    expect(localClock(at("2026-12-15T21:30:00Z"), "Not/AZone").minutes).toBe(22 * 60 + 30);
  });
});

describe("free vs Pro", () => {
  it("free keeps the basics and fixed quiet hours", () => {
    const p = effectivePrefs({ tasks: true, together: true, quiet_from: "23:30", quiet_to: "06:00", plans: false }, false);
    expect(p).toMatchObject({ plans: false, polls: true, whos_in: true, tasks: false, groceries: false, together: false, quiet_from: "22:00", quiet_to: "08:00" });
  });
  it("Pro keeps own choices", () => {
    expect(effectivePrefs({ groceries: true, quiet_from: "23:30" }, true)).toMatchObject({ groceries: true, quiet_from: "23:30", tasks: true });
  });
  it("free person never gets a Pro kind", () => {
    const d = decide([item({ kind: "task_assigned", subject: "Vet" })], ctx());
    expect(d.message).toBeNull();
    expect(d.dropped[0].why).toBe("off");
  });
});

describe("long-term reminders (WCW-224)", () => {
  /** Its date, so many days from the 15th (the day of ctx). */
  const on = (days: number) => new Date(Date.UTC(2026, 11, 15 + days)).toISOString().slice(0, 10);
  const remind = (days: number) => item({ kind: "remind", subject: "Car insurance", detail: on(days), url: "/app/reminders?r=1" });
  it("are part of Pro, and one switch turns them off", () => {
    expect(decide([remind(30)], ctx()).dropped[0].why).toBe("off");
    expect(decide([remind(30)], ctx({ pro: true, prefs: { reminders: false } })).dropped[0].why).toBe("off");
    expect(effectivePrefs({ reminders: true }, false).reminders).toBe(false);
    expect(effectivePrefs({}, true).reminders).toBe(true);
  });
  it("go out on their own, not in the evening round-up, and say what and how long", () => {
    const said = (days: number) => decide([remind(days)], ctx({ pro: true, digestOn: "2026-12-15" })).message;
    expect(said(30)).toMatchObject({ title: "Car insurance", body: "In 30 days · Flat", url: "/app/reminders?r=1", types: ["reminders"] });
    expect(said(0)!.body).toBe("Today · Flat");
    expect(said(1)!.body).toBe("Tomorrow · Flat");
    expect(said(60)!.body).toBe("In 2 months · Flat");
    // The same steps as the app: days up to 45, then months, never "1 months".
    expect(said(45)!.body).toBe("In 45 days · Flat");
    expect(said(46)!.body).toBe("In 2 months · Flat");
    expect(said(366)!.body).toBe("In 12 months · Flat");
    expect(said(3653)!.body).toBe("In 10 years · Flat");
  });
  it("given to you, it says how far off it is, not a weekday and an hour", () => {
    const given = (o: object) => decide([item({ kind: "task_assigned", subject: "Vet check-up", ...o })], ctx({ pro: true })).message!.body;
    expect(given({ detail: on(200), at: null })).toBe("Vet check-up · In 7 months · Flat");
    expect(given({ detail: on(-1), at: null })).toBe("Vet check-up · 1 day late · Flat");
    expect(given({ detail: on(-5), at: null })).toBe("Vet check-up · 5 days late · Flat");
    expect(given({ detail: "", at: null })).toBe("Vet check-up · Flat");
  });
  it("held back overnight, it counts from the morning it goes out", () => {
    const it = item({ kind: "task_assigned", subject: "Car insurance", detail: on(1), at: null, due_at: "2026-12-15T21:30:00Z" });
    const night = ctx({ pro: true, now: at("2026-12-15T21:30:00Z") });
    expect(decide([it], night).message).toBeNull();
    expect(decide([it], { ...night, now: at("2026-12-16T07:05:00Z") }).message!.body).toBe("Car insurance · Today · Flat");
  });
  it("read as a line among others", () => {
    const m = compose([remind(7), item({ kind: "poll_new", subject: "Where?" })], "Europe/Prague", false, on(0));
    expect(m.body).toBe("Car insurance, in 7 days\nNew poll: Where?");
  });
});

describe("decide", () => {
  it("sends one reminder for a plan", () => {
    const d = decide([item({ at: "2026-12-15T16:00:00Z", expires_at: "2026-12-15T16:00:00Z" })], ctx());
    expect(d.message).toMatchObject({ title: "Dinner", body: "Starts at 17:00 · Flat", url: "/app/calendar", urgency: "high" });
  });
  it("waits in quiet hours and drops what expired", () => {
    const night = ctx({ now: at("2026-12-15T22:30:00Z") });
    const waiting = decide([item({ kind: "poll_new", subject: "Where?" })], night);
    expect(waiting).toMatchObject({ message: null, sent: [], dropped: [] });
    const gone = decide([item({ expires_at: "2026-12-15T15:00:00Z" })], ctx());
    expect(gone.dropped[0].why).toBe("expired");
  });
  it("switched-off kinds are dropped", () => {
    const d = decide([item({ kind: "whos_in", detail: "Sam is going" })], ctx({ prefs: { whos_in: false } }));
    expect(d.dropped[0].why).toBe("off");
  });
  it("respects the daily cap", () => {
    const d = decide([item({ kind: "poll_new" })], ctx({ day: "2026-12-15", sent: 5 }));
    expect(d.message).toBeNull();
    expect(d.dropped[0].why).toBe("capped");
    expect(decide([item({ kind: "poll_new" })], ctx({ day: "2026-12-14", sent: 5 })).message).not.toBeNull();
  });
  it("round-up kinds wait for the round-up time, once a day", () => {
    const due = item({ kind: "task_due", subject: "Bins" });
    expect(decide([due], ctx({ pro: true })).message).toBeNull(); // 16:05 local, round-up at 18:00
    const evening = ctx({ pro: true, now: at("2026-12-15T17:10:00Z") });
    const d = decide([due], evening);
    expect(d.roundup).toBe(true);
    expect(d.message?.body).toBe("Bins, due today");
    expect(decide([due], { ...evening, digestOn: "2026-12-15" }).message).toBeNull();
  });
  it("groups several into one notification", () => {
    const d = decide([
      item({ kind: "whos_in", subject: "Dinner", detail: "Sam is going" }),
      item({ kind: "whos_in", subject: "Dinner", detail: "Alex is a maybe" }),
    ], ctx());
    expect(d.message).toMatchObject({ title: "Dinner", body: "Sam is going, Alex is a maybe" });
    const mixed = decide([item({ at: "2026-12-15T16:00:00Z" }), item({ kind: "poll_new", subject: "Where?", url: "/app/space?id=x&tab=polls" })], ctx());
    expect(mixed.message).toMatchObject({ title: "2 updates", body: "Dinner at 17:00\nNew poll: Where?", url: "/app" });
  });
  it("drops urgent items older than a day", () => {
    expect(decide([item({ kind: "poll_new", due_at: "2026-12-14T10:00:00Z" })], ctx()).dropped[0].why).toBe("stale");
  });
});

describe("words", () => {
  it("never shows place or notes, only what was queued", () => {
    const m = compose([item({ kind: "task_assigned", subject: "Vet", at: "2026-12-18T09:30:00Z" })], "Europe/Prague");
    expect(m).toMatchObject({ title: "New task for you", body: "Vet · Fri 10:30 · Flat" });
  });
  it("five or more lines end with a count", () => {
    const m = compose(Array.from({ length: 6 }, (_, i) => item({ kind: "poll_new", subject: `Q${i}` })), "Europe/Prague");
    expect(m.body.split("\n")).toHaveLength(5);
    expect(m.body.endsWith("and 2 more")).toBe(true);
  });
  it("links stay inside the app", () => {
    expect(safeUrl("/app/calendar")).toBe("/app/calendar");
    expect(safeUrl("https://evil.example")).toBe("/app");
    expect(safeUrl("/app//evil.example")).toBe("/app");
    expect(safeUrl("/application")).toBe("/app");
  });
});

describe("preference centre (WCW-203)", () => {
  it("own daily limit, never above five", () => {
    expect(decide([item({ kind: "poll_new" })], ctx({ day: "2026-12-15", sent: 2, prefs: { max_per_day: 2 } })).dropped[0].why).toBe("capped");
    expect(decide([item({ kind: "poll_new" })], ctx({ day: "2026-12-15", sent: 1, prefs: { max_per_day: 2 } })).message).not.toBeNull();
    expect(effectivePrefs({ max_per_day: 50 }, false).max_per_day).toBe(5);
    expect(effectivePrefs({ max_per_day: 0 }, false).max_per_day).toBe(1);
  });
  const sleep = { sleep_aware: true, quiet_days: { "2026-12-15": [["08:00", "17:30"]] as [string, string][] } };
  it("follow my sleep holds alerts after a night shift", () => {
    // 16:05 Prague: inside the 08:00–17:30 stretch.
    const held = decide([item({ kind: "poll_new" })], ctx({ pro: true, prefs: sleep }));
    expect(held).toMatchObject({ message: null, sent: [], dropped: [] });
    // 17:35 Prague: stretch over.
    expect(decide([item({ kind: "poll_new" })], ctx({ pro: true, prefs: sleep, now: at("2026-12-15T16:35:00Z") })).message).not.toBeNull();
    // Another day: usual hours only.
    expect(decide([item({ kind: "poll_new", due_at: "2026-12-16T14:00:00Z" })], ctx({ pro: true, prefs: sleep, now: at("2026-12-16T15:05:00Z") })).message).not.toBeNull();
  });
  it("follow my sleep is for everyone (SLEEP_AWARE_FREE, Plamen 2026-12-20), and keeps the night quiet", () => {
    expect(SLEEP_AWARE_FREE).toBe(true);
    expect(decide([item({ kind: "poll_new" })], ctx({ prefs: sleep })).message).toBeNull();
    expect(decide([item({ kind: "poll_new" })], ctx({ prefs: { ...sleep, sleep_aware: false } })).message).not.toBeNull();
    expect(decide([item({ kind: "poll_new" })], ctx({ pro: true, prefs: sleep, now: at("2026-12-15T23:30:00Z") })).message).toBeNull();
  });
  it("a stretch to midnight ends at 24:00", () => {
    expect(inSleep({ sleep_aware: true, quiet_days: { d: [["20:00", "24:00"]] } }, "d", 23 * 60 + 59)).toBe(true);
    expect(inSleep({ sleep_aware: true, quiet_days: { d: [["bad"]] as never } }, "d", 60)).toBe(false);
  });
  it("says who asks and what about, and what they answered (WCW-259)", () => {
    const tz = "Europe/Prague";
    // Names, the thing itself and numbers only: it reads the same in every language.
    expect(compose([item({ kind: "ask_new", subject: "Pizza", detail: "Alex" })], tz)).toMatchObject({ title: "Pizza?", body: "Alex", types: ["whos_in"] });
    expect(compose([item({ kind: "ask_new", subject: "Pizza?", detail: "Alex" })], tz).title).toBe("Pizza?");
    expect(compose([item({ kind: "ask_new", subject: "Pizza", detail: "Alex", at: "2026-12-19T18:00:00Z" })], tz)).toMatchObject({ title: "Pizza?", body: "Alex · 19.12. 19:00" });
    expect(compose([item({ kind: "ask_new", subject: "Trip", detail: "Alex", at: "2026-12-18T23:00:00Z" })], tz).body).toBe("Alex · 19.12."); // whole days
    expect(compose([item({ kind: "ask_new", subject: "Milk, bread", detail: "" })], tz).body).toBe("Flat");
    expect(compose([item({ kind: "ask_answered", subject: "Bins", detail: "Sam: yes" })], tz)).toMatchObject({ title: "Bins", body: "Sam: yes", types: ["whos_in"] });
    expect(compose([item({ kind: "ask_new", subject: "Pizza", detail: "Alex" }), item({ kind: "ask_answered", subject: "Bins", detail: "Sam: yes" })], tz).body).toBe("Alex · Pizza?\nBins · Sam: yes");
  });
  it("questions leave the last alert of the day for a plan that begins (WCW-259)", () => {
    const today = (sent: number, max = 5) => ctx({ day: "2026-12-15", sent, prefs: { max_per_day: max } });
    expect(decide([item({ kind: "ask_new" })], today(3)).message).not.toBeNull();
    expect(decide([item({ kind: "ask_new" }), item({ kind: "ask_answered" })], today(4)).dropped.map((d) => d.why)).toEqual(["capped", "capped"]);
    expect(decide([item({ kind: "plan_soon" })], today(4)).message).not.toBeNull();
    expect(decide([item({ kind: "ask_new" }), item({ kind: "plan_soon" })], today(4)).sent).toHaveLength(2);
    expect(decide([item({ kind: "ask_new" })], today(0, 1)).message).not.toBeNull();
  });
  it("questions and answers are free, and go with the Who’s in switch (WCW-259)", () => {
    for (const kind of ["ask_new", "ask_answered"] as const) {
      expect(PRO_KINDS.has(kind)).toBe(false);
      expect(decide([item({ kind })], ctx({ prefs: { whos_in: false } })).dropped).toMatchObject([{ why: "off" }]);
    }
  });
  it("messages say which switches they are about, and links carry them", () => {
    const m = compose([item({ kind: "poll_new" }), item({ kind: "poll_closing" }), item({ kind: "whos_in", detail: "x" })], "Europe/Prague");
    expect(m.types).toEqual(["polls", "whos_in"]);
    expect(openUrl("/app/spaces?s=1#p", ["polls"])).toBe("/app/spaces?s=1&wcwn=polls#p");
    expect(openUrl("/app", ["plans", "nope" as never])).toBe("/app?wcwn=plans");
    expect(safeUrl(openUrl("/app/calendar", ["plans"]))).toBe("/app/calendar?wcwn=plans");
  });
});
