import { beforeEach, describe, expect, it, vi } from "vitest";
import { historyFor } from "./domain/activity";
import { answerFor } from "./domain/planAnswers";

const KEY = "wcw-data-v1";

function fakeStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    keys: () => [...m.keys()],
  };
}

let storage: ReturnType<typeof fakeStorage>;
beforeEach(() => {
  vi.resetModules(); // fresh in-memory state per test
  storage = fakeStorage();
  vi.stubGlobal("localStorage", storage);
});

const profile = { name: "X", onboarded: true, currency: "EUR" };

describe("restore backup (QA-06)", () => {
  it("refuses the QA-06 repro and leaves current data untouched", async () => {
    const { actions, getState } = await import("./store");
    actions.setName("Alex");
    const before = JSON.stringify(getState());
    expect(() => actions.importJSON(JSON.stringify({ v: 1, profile, spaces: [], events: null }))).toThrow(
      /damaged \(events is not a list\).*unchanged/,
    );
    expect(JSON.stringify(getState())).toBe(before);
  });

  it("restores a sound backup, filling lists it doesn't have", async () => {
    const { actions, getState } = await import("./store");
    actions.importJSON(JSON.stringify({ v: 1, profile, spaces: [] }));
    expect(getState().profile.name).toBe("X");
    expect(getState().events).toEqual([]);
  });
});

describe("load damaged on-device data (QA-06)", () => {
  it("keeps the original aside and runs on a repaired copy", async () => {
    const raw = JSON.stringify({ v: 1, profile, spaces: [], events: null, tasks: [{ id: 1 }] });
    storage.setItem(KEY, raw);
    const { getState } = await import("./store");
    const s = getState();
    expect(s.events).toEqual([]);
    expect(s.tasks).toEqual([]);
    expect(s.profile.name).toBe("X");
    const aside = storage.keys().filter((k) => k.startsWith(`${KEY}-unreadable-`));
    expect(aside).toHaveLength(1);
    expect(storage.getItem(aside[0])).toBe(raw);
    expect(JSON.parse(storage.getItem(KEY)!).events).toEqual([]);
  });

  it("leaves sound data alone", async () => {
    const raw = JSON.stringify({ v: 1, profile, spaces: [], events: [], extra: "kept" });
    storage.setItem(KEY, raw);
    const { getState } = await import("./store");
    expect((getState() as unknown as { extra: string }).extra).toBe("kept");
    expect(storage.getItem(KEY)).toBe(raw);
    expect(storage.keys()).toEqual([KEY]);
  });
});

describe("repeating tasks (WCW-031)", () => {
  async function setup() {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 9)); // Tuesday 15 Dec 2026, local
    const store = await import("./store");
    const sp = store.actions.createSpace("Home", "household", ["Jamie"]);
    return { ...store, sp, jamie: store.getState().spaces.find((x) => x.id === sp)!.members[1].id };
  }

  it("ticking a weekly chore moves it to next week and passes the turn; Undo puts it back", async () => {
    const { actions, getState, sp, jamie, ME } = await setup();
    const id = actions.addTask(sp, "Bins", "2026-12-15", ME, { every: "week", interval: 1, rotate: [ME, jamie] });
    const r = actions.finishTask(id)!;
    const t = getState().tasks.find((x) => x.id === id)!;
    expect(t).toMatchObject({ done: false, due: "2026-12-22", assignee: jamie });
    expect(getState().tasks).toHaveLength(1);
    actions.putTask(r.before);
    expect(getState().tasks.find((x) => x.id === id)).toMatchObject({ due: "2026-12-15", assignee: ME, done: false });
    vi.useRealTimers();
  });

  it("a repeating task without a due day starts today", async () => {
    const { actions, getState, sp } = await setup();
    const id = actions.addTask(sp, "Water plants", undefined, undefined, { every: "day", interval: 1 });
    expect(getState().tasks.find((x) => x.id === id)).toMatchObject({ due: "2026-12-15", repeat: { start: "2026-12-15" } });
    vi.useRealTimers();
  });

  it("a long-term reminder moves to its next date when done, remembers the day and is no longer put off (WCW-224)", async () => {
    const { actions, getState, sp } = await setup();
    const at = (id: string) => getState().tasks.find((x) => x.id === id)!;
    const ins = actions.addTask(sp, "Car insurance", "2026-12-30", undefined, { every: "month", interval: 12 }, {}, { days: 30, about: "car", later: "2026-12-22" });
    const check = actions.addTask(sp, "Yearly check-up", "2026-12-30", undefined, { every: "month", interval: 12, fromDone: true }, {}, { days: 30 });
    const r = actions.finishTask(ins)!;
    actions.finishTask(check);
    expect(at(ins)).toMatchObject({ done: false, due: "2027-12-30", remind: { days: 30, about: "car", last: "2026-12-15" } });
    expect(at(ins).remind).not.toHaveProperty("later");
    expect(at(check)).toMatchObject({ done: false, due: "2027-12-15" }); // counted from today
    actions.unfinishTask(r.before);
    expect(at(ins)).toMatchObject({ due: "2026-12-30", remind: { later: "2026-12-22" } });
    const once = actions.addTask(sp, "Renew the passport", "2027-06-01", undefined, undefined, {}, { days: 180 });
    actions.finishTask(once);
    expect(at(once)).toMatchObject({ done: true, due: "2027-06-01" });
    vi.useRealTimers();
  });

  it("changing a reminder: a new date or rhythm counts from there, yearly can become once, Undo brings all of it back", async () => {
    const { actions, getState, sp, jamie } = await setup();
    const id = actions.addTask(sp, "Dentist", "2027-02-01", undefined, { every: "month", interval: 6, fromDone: true }, {}, { days: 14, about: "health" });
    const now = () => getState().tasks.find((x) => x.id === id)!;
    const lines = getState().activity.length;
    actions.editReminder(id, { title: "Dentist for Jamie", due: "2027-02-01", assignee: jamie, repeat: { every: "month", interval: 6 }, remind: { days: 30, about: "health" } });
    expect(now()).toMatchObject({ title: "Dentist for Jamie", assignee: jamie, remind: { days: 30 }, repeat: { every: "month", interval: 6, start: "2027-02-01" } });
    expect(now().repeat).not.toHaveProperty("fromDone");
    const undo = actions.editReminder(id, { title: "Dentist", due: "2027-03-05", remind: { days: 7 } });
    expect(now()).not.toHaveProperty("repeat");
    expect(now()).toMatchObject({ due: "2027-03-05", remind: { days: 7 } });
    undo();
    expect(now()).toMatchObject({ title: "Dentist for Jamie", due: "2027-02-01", repeat: { interval: 6 }, remind: { days: 30 } });
    expect(getState().activity.filter((a) => a.action === "edited")).toHaveLength(1);
    expect(getState().activity.length).toBe(lines + 1);
    vi.useRealTimers();
  });

  it("a new date opens a reminder that was over again and remembers when it was done; a new name leaves it over", async () => {
    const { actions, getState, sp } = await setup();
    const id = actions.addTask(sp, "Renew the passport", "2026-12-30", undefined, undefined, {}, { days: 180 });
    const now = () => getState().tasks.find((x) => x.id === id)!;
    actions.finishTask(id);
    actions.editReminder(id, { title: "Renew my passport", due: "2026-12-30", remind: { days: 180 } });
    expect(now()).toMatchObject({ title: "Renew my passport", done: true, doneBy: "me" });
    const undo = actions.editReminder(id, { title: "Renew my passport", due: "2036-12-01", remind: { days: 180 } });
    expect(now()).toMatchObject({ done: false, due: "2036-12-01", remind: { days: 180, last: "2026-12-15" } });
    expect(now()).not.toHaveProperty("doneBy");
    expect(now()).not.toHaveProperty("doneAt");
    undo();
    expect(now()).toMatchObject({ done: true, doneBy: "me", due: "2026-12-30" });
    actions.editReminder(id, { title: "Renew my passport", due: "2026-12-30", repeat: { every: "month", interval: 12 }, remind: { days: 30 } });
    expect(now()).toMatchObject({ done: false, repeat: { interval: 12, start: "2026-12-30" } });
    vi.useRealTimers();
  });

  it("no longer counting from the day it's done: the next ones count from the date it has now, not the first one ever", async () => {
    const { actions, getState, sp } = await setup();
    const id = actions.addTask(sp, "Dentist", "2026-02-01", undefined, { every: "month", interval: 6, fromDone: true }, {}, { days: 14 });
    const now = () => getState().tasks.find((x) => x.id === id)!;
    actions.finishTask(id);
    expect(now().due).toBe("2027-06-15");
    actions.editReminder(id, { title: "Dentist", due: "2027-06-15", repeat: { every: "month", interval: 6 }, remind: { days: 14 } });
    expect(now().repeat).toEqual({ every: "month", interval: 6, start: "2027-06-15" });
    vi.useRealTimers();
  });

  it("a reminder known by its last date keeps that day: the 31st stays the 31st where the month has one", async () => {
    const { actions, getState, sp } = await setup();
    const id = actions.addTask(sp, "Boiler service", "2027-02-28", undefined, { every: "month", interval: 6, start: "2026-08-31" }, {}, { days: 14 });
    const now = () => getState().tasks.find((x) => x.id === id)!;
    expect(now().repeat!.start).toBe("2026-08-31");
    actions.finishTask(id);
    expect(now().due).toBe("2027-08-31");
    vi.useRealTimers();
  });

  it("plain tasks still just tick off", async () => {
    const { actions, getState, sp } = await setup();
    const id = actions.addTask(sp, "Return parcel");
    actions.finishTask(id);
    expect(getState().tasks.find((x) => x.id === id)?.done).toBe(true);
    vi.useRealTimers();
  });

  it("a damaged repeat rule (e.g. from a newer release) is treated as a plain task, not dropped", async () => {
    const { actions, getState, sp } = await setup();
    const id = actions.addTask(sp, "Odd", "2026-12-15");
    actions.putTask({ ...getState().tasks.find((x) => x.id === id)!, repeat: { every: "year" } as never });
    actions.finishTask(id);
    expect(getState().tasks.find((x) => x.id === id)?.done).toBe(true);
    vi.useRealTimers();
  });
});

describe("keep a Free Together result as a space (WCW-032)", () => {
  const week = (blocks: number[]) => Array.from({ length: 28 }, (_, i) => blocks.includes(i));
  const t = { v: 1 as const, week: "2027-05-10", people: [{ name: "Alex", free: week([2, 3]) }, { name: "Sam", free: week([2, 6]) }] };

  it("onboards a new device as the person picked and fills both weeks", async () => {
    const { actions, getState, ME } = await import("./store");
    const { weekPlan } = await import("./plan");
    const id = actions.importTogether(t, 1);
    const s = getState();
    expect(s.profile).toMatchObject({ name: "Sam", onboarded: true });
    const sp = s.spaces.find((x) => x.id === id)!;
    expect(sp).toMatchObject({ name: "Sam & Alex", kind: "couple" });
    expect(sp.members.map((m) => m.name)).toEqual(["Sam", "Alex"]);
    expect(s.activeSpaceId).toBe(id);
    // Sam's availability is stored under ME, Alex's under the other member
    const alex = sp.members.find((m) => m.id !== ME)!.id;
    expect(s.availability.filter((a) => a.memberId === ME && a.status === "free")).toHaveLength(2);
    expect(s.availability.filter((a) => a.memberId === alex && a.status === "free")).toHaveLength(1);
    // Find time sees Monday evening as the confirmed shared window, nothing "possible"
    const ws = weekPlan(s, sp, "2027-05-10", 1, undefined, 0).flatMap((d) => d.windows);
    expect(ws).toHaveLength(1);
    expect(ws[0].kind).toBe("confirmed");
    expect((ws[0].end - ws[0].start) / 3_600_000).toBe(6);
  });

  it("keeps every shared evening when each follows a busy day (fix batch 2026-12-20, item 1)", async () => {
    const { actions, getState } = await import("./store");
    const { weekPlan, recoveryOf, participantsFor } = await import("./plan");
    // Mon, Wed and Sat evenings for both, nothing else: Find time showed "No 2 h overlap yet".
    const both = { v: 1 as const, week: "2027-05-10", people: [{ name: "Ana", free: week([2, 10, 22]) }, { name: "Petr", free: week([2, 10, 22]) }] };
    for (const me of [0, 1]) {
      const id = actions.importTogether(both, me);
      const s = getState();
      const sp = s.spaces.find((x) => x.id === id)!;
      const ws = weekPlan(s, sp, "2027-05-10", 2, undefined, 0).flatMap((d) => d.windows);
      expect(ws.map((w) => [w.kind, (w.end - w.start) / 3_600_000])).toEqual([["confirmed", 6], ["confirmed", 6], ["confirmed", 6]]);
      expect(recoveryOf(participantsFor(s, sp))).toEqual([]);
    }
  });

  it("never loses an overlap, whatever was marked: every span, 2 or 3 people, sparse to nearly free (2026-12-22)", async () => {
    const { actions, getState } = await import("./store");
    const { weekPlan } = await import("./plan");
    const { addDays } = await import("./dates");
    const { blockRange } = await import("./together");
    const { daysOf, sharedBlocks, windows } = await import("./domain/together");
    let seed = 7;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    let checked = 0;
    for (let k = 0; k < 120; k++) {
      const link = { v: 1 as const, week: "2027-05-10", span: (["week", "fortnight", "weekends"] as const)[k % 3], people: [] as { name: string; free: boolean[] }[] };
      const days = daysOf(link);
      const chance = [0.1, 0.3, 0.6, 0.9][k % 4];
      link.people = Array.from({ length: k % 5 === 0 ? 3 : 2 }, (_, i) => ({ name: `P${i}`, free: Array.from({ length: days.length * 4 }, () => rnd() < chance) }));
      for (const old of getState().spaces.filter((x) => x.kind !== "personal")) actions.deleteSpace(old.id);
      const id = actions.importTogether(link, k % 2);
      const s = getState();
      const sp = s.spaces.find((x) => x.id === id)!;
      for (const w of windows(sharedBlocks(link.people), days)) {
        // Block by block: a long overlap may be shown in two weeks' lists, but no hour of it may go missing.
        for (let b = w.first; b <= w.last; b++) {
          const { start, end } = blockRange(days, b);
          const shown = [-7, -6, -5, -4, -3, -2, -1, 0].flatMap((d) => weekPlan(s, sp, addDays(days[Math.floor(b / 4)], d), 2, undefined, 0).flatMap((x) => x.windows));
          expect(shown.some((x) => x.kind === "confirmed" && x.start <= start && x.end >= end), `link ${k}, block ${b}`).toBe(true);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(500);
  });

  it("still has the overlap after the space moved into an account and came back (2026-12-22)", async () => {
    const { actions, getState, emptyState } = await import("./store");
    const { weekPlan } = await import("./plan");
    const { diffState } = await import("./cloud/diff");
    const both = { v: 1 as const, week: "2027-05-10", people: [{ name: "Ana", free: week([2, 10, 22]) }, { name: "Petr", free: week([2, 10, 22]) }] };
    const id = actions.importTogether(both, 0);
    const s = getState();
    const sp = s.spaces.find((x) => x.id === id)!;
    // First sign-in uploads what is on the device: both people's times go, also the one without an account.
    const sent = new Set(diffState(emptyState(), s).filter((o) => o.kind === "availability" && o.op === "put").map((o) => o.id));
    const kept = { ...s, availability: s.availability.filter((a) => sent.has(a.id)) };
    for (const m of sp.members) expect(kept.availability.filter((a) => a.memberId === m.id && a.status === "free")).toHaveLength(3);
    expect(weekPlan(kept, sp, "2027-05-10", 2, undefined, 0).flatMap((d) => d.windows)).toHaveLength(3);
  });

  it("adds a space for someone already set up, keeping their name", async () => {
    const { actions, getState } = await import("./store");
    actions.completeOnboarding("Me Myself", null);
    const id = actions.importTogether(t, 0);
    const s = getState();
    expect(s.profile.name).toBe("Me Myself");
    expect(s.spaces).toHaveLength(2);
    expect(s.spaces.find((x) => x.id === id)!.members.map((m) => m.name)).toEqual(["Me Myself", "Sam"]);
  });

  it("keeps a later week with the same people in the space they have, however often (WCW-252)", async () => {
    const { actions, getState, spaceOfLink } = await import("./store");
    const evenings = (names: [string, string], free: number[], start: string) => ({ v: 1 as const, week: start, people: names.map((name) => ({ name, free: week(free) })) });
    const id = actions.importTogether(evenings(["Alex", "Sam"], [2], "2027-05-10"), 1);
    const other = actions.createSpace("Trip", "travel", ["Kim"]);
    // Two spaces of one's own is all that Free has: the same people don't need a third.
    for (const start of ["2027-05-10", "2027-05-12", "2027-05-17"]) expect(actions.importTogether(evenings(["Sam", " alex "], [6], start), 0)).toBe(id);
    const s = getState();
    expect(s.activeSpaceId).toBe(id);
    expect(s.spaces.filter((x) => x.kind !== "personal").map((x) => x.name)).toEqual(["Sam & Alex", "Trip"]);
    const free = s.availability.filter((a) => a.spaceId === id && a.status === "free").map((a) => `${a.memberId === "me"} ${new Date(a.start).getDate()}`).sort();
    expect(free).toEqual(["false 11", "false 13", "false 18", "true 11", "true 13", "true 18"]);
    expect(spaceOfLink(s, evenings(["Sam", "Kim"], [2], "2027-05-10"), 0)?.id).toBe(other);
    expect(spaceOfLink(s, evenings(["Sam", "Robin"], [2], "2027-05-10"), 0)).toBeUndefined();
    // Two that match: the one that is open.
    const twin = structuredClone(s.spaces.find((x) => x.id === id)!);
    expect(spaceOfLink({ ...s, spaces: [...s.spaces, { ...twin, id: "twin" }], activeSpaceId: "twin" }, evenings(["Sam", "Alex"], [2], "2027-05-10"), 0)?.id).toBe("twin");
  });

  it("somebody else who answers on this phone gets a space of their own (WCW-254)", async () => {
    const { actions, getState, spaceOfLink } = await import("./store");
    const link = (me: string, free: number[]) => ({ v: 1 as const, week: "2027-05-10", people: [{ name: "Sam", free: week([2]) }, { name: me, free: week(free) }] });
    const mine = actions.importTogether(link("Alex", [2, 6]), 1), times = () => getState().availability.filter((a) => a.spaceId === mine);
    const before = times();
    const other = actions.importTogether(link("Robin", [9]), 1);
    expect(other).not.toBe(mine);
    expect(times()).toEqual(before);
    // From then on each of them has their own, whichever is open.
    for (const open of [mine, other]) {
      const s = { ...getState(), activeSpaceId: open };
      expect([spaceOfLink(s, link("alex", [6]), 1)?.id, spaceOfLink(s, link("Robin", [6]), 1)?.id]).toEqual([mine, other]);
    }
    // Also after those links are over: the space made from a link has their name on it.
    localStorage.removeItem("wcw-together-kept");
    for (const open of [mine, other]) {
      const s = { ...getState(), activeSpaceId: open };
      expect([spaceOfLink(s, link("Aléx Novák", [6]), 1)?.id, spaceOfLink(s, link("robin", [6]), 1)?.id]).toEqual([mine, other]);
    }
  });

  it("whoever has another name in the app, or puts it right, keeps the space they have (WCW-254)", async () => {
    const { actions, getState, spaceOfLink, ME } = await import("./store");
    const { noteMade } = await import("./togetherSent");
    const { encodeTogether } = await import("./domain/together");
    const link = (me: string, start = "2027-05-10") => ({ v: 1 as const, week: start, people: [{ name: "Sam", free: week([2]) }, { name: me, free: week([6]) }] });
    actions.setName("Alexandra");
    const id = actions.importTogether(link("Jiří"), 1), found = (t: Parameters<typeof spaceOfLink>[1], s = getState()) => spaceOfLink(s, t, 1)?.id;
    // The same person without the accent, with a last name, and after changing the name in the app.
    for (const name of ["Jiri", "Jiří Novák"]) expect(found(link(name))).toBe(id);
    actions.setName("Kim");
    expect(found(link("Jiri", "2027-05-17"))).toBe(id);
    // The name on the link put right, with no word in common.
    const first = encodeTogether(link("Jiří")), right = link("George");
    expect(found(right)).toBeUndefined();
    noteMade(encodeTogether(right), first);
    expect(found(right)).toBe(id);
    // The link over: whatever the name, as nobody's times can be lost. So is a space that no link went into.
    localStorage.removeItem("wcw-together-kept");
    expect(found(link("Ali", "2027-05-24"))).toBe(id);
    // Somebody else goes into it then, as there is no other. The one with the name on it finds it again all the same.
    expect(actions.importTogether(link("Robin", "2027-05-24"), 1)).toBe(id);
    expect([found(link("Jiri", "2027-05-24")), found(link("Kim", "2027-05-24"))]).toEqual([id, undefined]);
    // The space that Sam has joined comes before the one with the name on it.
    const s = getState(), joined = { ...structuredClone(s.spaces.find((x) => x.id === id)!), id: "joined", name: "Us" };
    joined.members.forEach((m) => { if (m.id !== ME) m.account = true; });
    expect(found(link("Jiri"), { ...s, spaces: [...s.spaces, joined] })).toBe("joined");
  });

  it("finds the space again when one of the others left it or has another name since (WCW-254)", async () => {
    const { actions, getState, spaceOfLink } = await import("./store");
    const link = (names: string[], start = "2027-05-10") => ({ v: 1 as const, week: start, people: names.map((name) => ({ name, free: week([2]) })) });
    const three = actions.importTogether(link(["Kim", "Sam", "Alex"]), 2);
    const without = (name: string) => ({ ...getState(), spaces: getState().spaces.map((x) => ({ ...x, members: x.members.filter((m) => m.name !== name) })) });
    expect(spaceOfLink(without("Kim"), link(["Sam", "Alex"], "2027-05-12"), 1)?.id).toBe(three);
    const s = getState(), two = { ...s, spaces: s.spaces.map((x) => ({ ...x, name: "Us", members: x.members.filter((m) => m.name !== "Kim").map((m) => (m.name === "Sam" ? { ...m, name: "Samuel", account: true } : m)) })) };
    expect(spaceOfLink(two, link(["Samuel", "Alex"], "2027-05-12"), 1)?.id).toBe(three);
    expect(spaceOfLink(two, link(["Samuel", "Robin"], "2027-05-12"), 1)).toBeUndefined();
  });

  it("never writes for somebody who has joined (WCW-252)", async () => {
    const { actions, getState, putState, ME } = await import("./store").then((m) => ({ ...m, putState: m.replaceState }));
    const id = actions.importTogether(t, 1);
    const s = getState(), alex = s.spaces.find((x) => x.id === id)!.members.find((m) => m.id !== ME)!.id;
    const theirs = [{ id: "own", spaceId: id, memberId: alex, start: Date.UTC(2027, 4, 11, 16), end: Date.UTC(2027, 4, 11, 20), status: "free" as const }];
    putState({ ...s, spaces: s.spaces.map((x) => (x.id === id ? { ...x, members: x.members.map((m) => ({ ...m, account: true })) } : x)), availability: [...s.availability.filter((a) => a.memberId === ME), ...theirs] });
    expect(actions.importTogether({ ...t, people: [{ name: "Alex", free: week([10]) }, { name: "Sam", free: week([10]) }] }, 1)).toBe(id);
    const now = getState().availability;
    expect(now.filter((a) => a.memberId === alex)).toEqual(theirs);
    expect(now.filter((a) => a.memberId === ME && a.status === "free")).toHaveLength(1);
  });

  const eve = (names: string[], start: string, ...free: number[][]) => ({ v: 1 as const, week: start, people: names.map((name, i) => ({ name, free: week(free[i] ?? free[0]) })) });
  const freeIn = (s: import("./store").State, id: string, who: (m: string) => boolean) =>
    s.availability.filter((a) => a.spaceId === id && a.status === "free" && who(a.memberId)).map((a) => new Date(a.start).getDate()).sort((a, b) => a - b);

  it("an earlier version of a week never takes the place of the one kept after it (WCW-252)", async () => {
    const { actions, getState, keptAs, ME } = await import("./store");
    const { encodeTogether } = await import("./domain/together");
    const { noteMade, noteOpened, noteWent } = await import("./togetherSent");
    const first = eve(["Ana", "Sam"], "2027-05-10", [2, 10], [2, 10]), changed = eve(["Ana", "Sam"], "2027-05-10", [10], [2, 10]);
    noteMade(encodeTogether(first), encodeTogether({ ...first, people: [first.people[0]] }), { me: "Sam" });
    noteWent(encodeTogether(first), "shared");
    noteOpened(changed, encodeTogether(changed));
    const id = actions.importTogether(changed, 1);
    expect([keptAs(getState(), changed, 1), keptAs(getState(), first, 1)]).toEqual(["kept", "later"]);
    actions.setActiveSpace(null);
    expect(actions.importTogether(first, 1)).toBe(id);
    expect(freeIn(getState(), id, (m) => m !== ME)).toEqual([12]);
    expect(getState().activeSpaceId).toBe(id);
    // The days after it are another matter, and so is the same week in a new space.
    const next = eve(["Ana", "Sam"], "2027-05-17", [2]);
    expect(keptAs(getState(), next, 1)).toBeNull();
    actions.importTogether(next, 1);
    expect([keptAs(getState(), changed, 1), keptAs(getState(), next, 1)]).toEqual(["kept", "kept"]);
    actions.deleteSpace(id);
    expect(keptAs(getState(), first, 1)).toBeNull();
    const anew = actions.importTogether(first, 1);
    expect(freeIn(getState(), anew, (m) => m !== ME)).toEqual([10, 12]);
  });

  it("goes into the space they have joined, not into a copy nobody else sees (WCW-252)", async () => {
    const { actions, getState, replaceState, spaceOfLink } = await import("./store");
    const link = eve(["Ana", "Sam"], "2027-05-10", [2]);
    const copy = actions.importTogether(link, 1);
    const s = getState(), own = s.spaces.find((x) => x.id === copy)!;
    const joined = { ...own, id: "joined", name: "Ana & Sam", owner: "ana", members: own.members.map((m) => (m.name === "Ana" ? { ...m, id: "ana", account: true } : m)) };
    replaceState({ ...s, spaces: [...s.spaces, joined] });
    for (const open of [null, copy, "joined"]) expect(spaceOfLink({ ...getState(), activeSpaceId: open }, link, 1)?.id).toBe("joined");
    actions.setActiveSpace(null);
    expect(actions.importTogether(eve(["Ana", "Sam"], "2027-05-17", [2]), 1)).toBe("joined");
    expect(getState().activeSpaceId).toBe("joined");
  });

  it("says before the tap that a week can't be kept, and why (WCW-252)", async () => {
    const { actions, keepBlock, getState, spaceCapText } = await import("./store");
    const five = eve(["Ana", "Sam", "Kim", "Leo", "Mia"], "2027-05-10", [2]);
    for (const me of [-1, 0]) expect(keepBlock(getState(), five, me)).toMatchObject({ text: expect.stringMatching(/holds up to 4 people and this week has 5/) });
    actions.importTogether(eve(["Ana", "Sam"], "2027-05-10", [2]), 0);
    expect(keepBlock(getState(), eve(["Ana", "Lee"], "2027-05-10", [2]), 0)).toBeNull();
    actions.importTogether(eve(["Ana", "Kim"], "2027-05-10", [2]), 0);
    for (const me of [-1, 0]) expect(keepBlock(getState(), eve(["Ana", "Lee"], "2027-05-10", [2]), me)).toEqual({ text: spaceCapText(), spaces: true });
    // The people of a space that is there have room.
    for (const me of [-1, 0]) expect(keepBlock(getState(), eve(["Ana", "Sam"], "2027-05-17", [2]), me)).toBeNull();
  });
});

describe("people per space follow Pro (WCW-010, WCW-D71)", () => {
  it("a Free space stops at 4 and points to Pro; a Pro space takes up to 8", async () => {
    const store = await import("./store");
    const { setProSpaces } = await import("./proSpaces");
    const sp = store.actions.createSpace("Home", "family", ["A", "B", "C"]);
    expect(() => store.actions.addMember(sp, "Five")).toThrow(/Free spaces hold up to 4 people\. Pro makes room for 8/);
    setProSpaces([sp]);
    for (let i = 5; i <= 8; i++) store.actions.addMember(sp, `P${i}`);
    expect(store.getState().spaces.find((x) => x.id === sp)!.members).toHaveLength(8);
    expect(() => store.actions.addMember(sp, "Extra")).toThrow(/full \(8 people on Pro\)/);
    setProSpaces([]); // Pro ended: nobody is removed, only adding stops
    expect(store.getState().spaces.find((x) => x.id === sp)!.members).toHaveLength(8);
    expect(() => store.actions.addMember(sp, "Extra")).toThrow(/Free spaces hold up to 4/);
  });

  it("somebody added while splitting a cost keeps the id the cost knows them by, and the room is asked about first (WCW-244)", async () => {
    const store = await import("./store");
    const sp = store.actions.createSpace("Home", "couple", []);
    expect(store.memberBlock(store.getState(), sp, 3)).toBeNull();
    expect(store.memberBlock(store.getState(), sp, 4)).toMatch(/Free spaces hold up to 4 people\. Pro makes room for 8/);
    expect(store.actions.addMember(sp, " Sam ", "sam-1")).toBe("sam-1");
    expect(store.getState().spaces.find((x) => x.id === sp)!.members[1]).toEqual({ id: "sam-1", name: "Sam" });
    // The same tap twice adds nobody twice.
    store.actions.addMember(sp, "Sam", "sam-1");
    expect(store.getState().spaces.find((x) => x.id === sp)!.members).toHaveLength(2);
    store.actions.addMember(sp, "Kim");
    store.actions.addMember(sp, "Robin");
    expect(store.memberBlock(store.getState(), sp)).toMatch(/Free spaces hold up to 4/);
    const s = store.getState();
    expect(store.memberBlock({ ...s, spaces: [{ ...s.spaces[0], kind: "personal" }] }, s.spaces[0].id)).toMatch(/just for you/);
  });

  it("Free is one space of up to 4 and one of up to 2; a Pro space doesn't count", async () => {
    const store = await import("./store");
    const { setProSpaces } = await import("./proSpaces");
    store.actions.completeOnboarding("Me", null);
    const family = store.actions.createSpace("Family", "family", ["A", "B", "C"]);
    expect(() => store.actions.createSpace("Crew", "friends", ["X", "Y"])).toThrow(/one of up to 2/);
    const pair = store.actions.createSpace("Us", "couple", ["X"]);
    expect(store.spaceMemberCap(store.getState(), pair)).toBe(2);
    expect(() => store.actions.addMember(pair, "Y")).toThrow(/this is the smaller one/);
    expect(() => store.actions.createSpace("Third", "friends", [])).toThrow(/Free includes 2 shared spaces/);
    setProSpaces([family]); // Pro space: up to 8 and frees a Free slot
    expect(store.spaceMemberCap(store.getState(), family)).toBe(8);
    store.actions.addMember(pair, "Y");
    expect(store.ownedSharedCount(store.getState())).toBe(1);
    setProSpaces([]);
  });

  it("onboarding and a kept Free Together week follow the Free size", async () => {
    const store = await import("./store");
    expect(() => store.actions.completeOnboarding("Me", { name: "Big", kind: "family", people: ["A", "B", "C", "D"] })).toThrow(/up to 4/);
    const t = { v: 1 as const, week: "2027-05-10", people: ["Me", "A", "B", "C", "D"].map((name) => ({ name, free: Array.from({ length: 28 }, () => false) })) };
    expect(() => store.actions.importTogether(t, 0)).toThrow(/holds up to 4 people and this week has 5/);
  });
});

describe("detailed to-dos (WCW-058)", () => {
  async function setup() {
    const store = await import("./store");
    const sp = store.actions.createSpace("Home", "household", ["Jamie"]);
    return { ...store, sp, jamie: store.getState().spaces.find((x) => x.id === sp)!.members[1].id };
  }

  it("saves type, time, place and notes, and remembers who added it", async () => {
    const { actions, getState, sp, jamie } = await setup();
    const id = actions.addTask(sp, "Vet check-up", "2027-05-12", jamie, undefined, { kind: "vet", time: "14:30", mins: 45, place: "Clinic", note: "Card" });
    expect(getState().tasks.find((t) => t.id === id)).toMatchObject({ assignee: jamie, kind: "vet", time: "14:30", mins: 45, place: "Clinic", note: "Card", by: "me" });
  });

  it("an only-me to-do is always mine", async () => {
    const { actions, getState, sp, jamie, ME } = await setup();
    const id = actions.addTask(sp, "Present", undefined, jamie, undefined, { private: true });
    expect(getState().tasks.find((t) => t.id === id)).toMatchObject({ private: true, assignee: ME });
  });

  it("editing changes the details, clears what was emptied, keeps who added it", async () => {
    const { actions, getState, sp } = await setup();
    const id = actions.addTask(sp, "Dentist", "2027-05-12", undefined, undefined, { kind: "doctor", time: "09:00", place: "Clinic" });
    actions.editTask(id, { title: "Dentist, both kids", due: "2027-05-13", kind: "doctor", place: "" });
    const t = getState().tasks.find((x) => x.id === id)!;
    expect(t).toMatchObject({ title: "Dentist, both kids", due: "2027-05-13", kind: "doctor", by: "me" });
    expect(t.time).toBeUndefined();
    expect(t.place).toBeUndefined();
  });
});

describe("who did what on groceries (WCW-103)", () => {
  async function home() {
    const store = await import("./store");
    store.actions.completeOnboarding("Alex", { name: "Home", kind: "household", people: ["Ana"] });
    const sp = store.getState().spaces.find((x) => x.name === "Home")!;
    return { ...store, sp };
  }

  it("adding, ticking, changing and removing each leave a line and stamp the item", async () => {
    const { actions, getState, sp } = await home();
    const [id] = actions.addShopping(sp.id, ["2 milk"]);
    expect(getState().shopping[0]).toMatchObject({ addedBy: "me", title: "milk", qty: "2" });
    actions.toggleShopping(id);
    expect(getState().shopping[0]).toMatchObject({ done: true, doneBy: "me" });
    const undoEdit = actions.editShopping({ ...getState().shopping[0], title: "oat milk" });
    expect(getState().shopping[0]).toMatchObject({ title: "oat milk", editedBy: "me" });
    expect(getState().activity.map((a) => a.action)).toEqual(["added", "bought", "edited"]);
    undoEdit();
    expect(getState().shopping[0].title).toBe("milk");
    expect(getState().shopping[0].editedBy).toBeUndefined();
    expect(getState().activity.map((a) => a.action)).toEqual(["added", "bought"]);
    const before = getState().shopping[0];
    actions.deleteShopping(id);
    expect(getState().activity.at(-1)).toMatchObject({ action: "removed", title: "milk" });
    actions.restore("shopping", before);
    expect(getState().activity.map((a) => a.action)).toEqual(["added", "bought"]);
  });

  it("an un-tick clears who bought it; Undo of an add leaves nothing behind", async () => {
    const { actions, getState, sp } = await home();
    const ids = actions.addShopping(sp.id, ["Bread", "Eggs"]);
    actions.toggleShopping(ids[0]);
    actions.toggleShopping(ids[0]); // a slip: tick and un-tick at once
    expect(getState().shopping[0].doneBy).toBeUndefined();
    // Both lines stay: the tick may be with the others already, and the week's points take it back (WCW-261).
    expect(getState().activity.map((a) => a.action)).toEqual(["added", "added", "bought", "unbought"]);
    expect(historyFor(getState().activity, sp.id, "shopping").map((l) => l.action)).toEqual(["added"]);
    actions.unaddShopping(ids);
    expect(getState().shopping).toEqual([]);
    expect(historyFor(getState().activity, sp.id, "shopping")).toEqual([]);
  });

  it("Clear logs each bought item; deleting the space forgets its history", async () => {
    const { actions, getState, sp } = await home();
    const ids = actions.addShopping(sp.id, ["Bread", "Eggs"]);
    ids.forEach((id) => actions.toggleShopping(id));
    actions.clearBought(sp.id);
    expect(getState().activity.filter((a) => a.action === "cleared").map((a) => a.title)).toEqual(["Bread", "Eggs"]);
    actions.deleteSpace(sp.id);
    expect(getState().activity).toEqual([]);
  });
});

describe("who did what on to-dos and chores (WCW-103)", () => {
  async function home() {
    const store = await import("./store");
    store.actions.completeOnboarding("Alex", { name: "Home", kind: "household", people: ["Ana"] });
    const sp = store.getState().spaces.find((x) => x.name === "Home")!;
    return { ...store, sp };
  }

  it("a chore's turn remembers who did it; Undo takes it back, also where the tick has gone up already", async () => {
    const { actions, getState, sp } = await home();
    const id = actions.addTask(sp.id, "Bins", undefined, undefined, { every: "week", interval: 1 });
    const r = actions.finishTask(id)!;
    expect(getState().tasks[0]).toMatchObject({ done: false, doneBy: "me" });
    expect(getState().activity.map((a) => a.action)).toEqual(["added", "done"]);
    actions.unfinishTask(r.before);
    expect(getState().tasks[0].doneBy).toBeUndefined();
    expect(getState().activity.map((a) => a.action)).toEqual(["added", "done", "undone"]);
    expect(historyFor(getState().activity, sp.id, "tasks").map((l) => l.action)).toEqual(["added"]);
  });

  it("a rename keeps the old name for the history; Undo puts both back", async () => {
    const { actions, getState, sp } = await home();
    const id = actions.addTask(sp.id, "Bins");
    const undo = actions.editTask(id, { title: "Bins and recycling" });
    expect(getState().tasks[0]).toMatchObject({ title: "Bins and recycling", editedBy: "me" });
    expect(getState().activity.at(-1)).toMatchObject({ action: "edited", was: "Bins", title: "Bins and recycling" });
    undo();
    expect(getState().tasks[0].title).toBe("Bins");
    expect(getState().activity.map((a) => a.action)).toEqual(["added"]);
  });

  it("an only-me to-do leaves no line; Undo of an add leaves nothing", async () => {
    const { actions, getState, sp } = await home();
    const secret = actions.addTask(sp.id, "Gift for Ana", undefined, undefined, undefined, { private: true });
    actions.finishTask(secret);
    actions.deleteTask(secret);
    expect(getState().activity).toEqual([]);
    const id = actions.addTask(sp.id, "Dishes");
    actions.unadd("tasks", [id]);
    expect(getState().tasks).toEqual([]);
    expect(getState().activity).toEqual([]);
  });
});

describe("what people said about a plan (WCW-261)", () => {
  it("leaves a line the others get, never the plan's name, and the newest word counts", async () => {
    const { actions, getState } = await import("./store");
    actions.completeOnboarding("Alex", { name: "Home", kind: "household", people: ["Ana"] });
    const sp = getState().spaces.find((x) => x.name === "Home")!, start = Date.now() - 3 * 3_600_000;
    const id = actions.addEvent({ spaceId: sp.id, title: "Surprise for Ana", start, end: start + 3_600_000, allDay: false });
    actions.sayPlan(id, "missed");
    actions.sayPlan(id, "kept");
    const lines = getState().activity.filter((a) => a.list === "plans");
    expect(lines.map((a) => [a.action, a.itemId, a.spaceId, a.by, a.was, a.title])).toEqual([
      ["missed", id, sp.id, "me", new Date(start).toISOString(), "Plan"],
      ["kept", id, sp.id, "me", new Date(start).toISOString(), "Plan"],
    ]);
    expect(lines[1].at).toBeGreaterThan(lines[0].at); // two taps in one millisecond still have an order
    expect(answerFor(getState().activity, { id, start })).toBe("kept");
  });

  it("says nothing about a plan that is gone, or one that is only mine", async () => {
    const { actions, getState } = await import("./store");
    actions.completeOnboarding("Alex", { name: "Home", kind: "household", people: ["Ana"] });
    const own = getState().spaces.find((x) => x.kind === "personal")!, start = Date.now() - 3 * 3_600_000;
    const id = actions.addEvent({ spaceId: own.id, title: "Run", start, end: start + 3_600_000, allDay: false });
    actions.sayPlan(id, "kept");
    actions.sayPlan("nowhere", "kept");
    expect(getState().activity.filter((a) => a.list === "plans")).toEqual([]);
  });
});

describe("costs on budget lines, and spend goals (WCW-227)", () => {
  const lines = [{ id: "r", name: "Rent", plannedMinor: 90_000, preset: "rent" as const }, { id: "g", name: "Groceries", plannedMinor: 40_000, preset: "groceries" as const }, { id: "own", name: "Dog", plannedMinor: 5_000 }];
  async function setup() {
    const store = await import("./store");
    const sp = store.actions.createSpace("Home", "household", ["Jamie"]);
    const cost = (title: string, totalMinor: number, category?: string) => ({ spaceId: sp, title, paidBy: store.ME, currency: "EUR" as const, totalMinor, shares: [{ memberId: store.ME, amountMinor: totalMinor }], date: "2026-12-10", ...(category ? { category } : {}) });
    const budget = () => store.getState().budgets.find((b) => b.spaceId === sp);
    return { ...store, sp, cost, budget };
  }

  it("puts a cost on another line in place: the same cost, thanks and all, and back to what its title says", async () => {
    const { actions, getState, cost } = await setup();
    const id = actions.addExpense(cost("Tesco", 2_500));
    actions.thankFor(id, true);
    actions.sortExpense(id, "groceries");
    expect(getState().expenses).toEqual([{ ...cost("Tesco", 2_500), id, thanks: ["me"], category: "groceries" }]);
    actions.sortExpense(id, undefined);
    expect(getState().expenses).toEqual([{ ...cost("Tesco", 2_500), id, thanks: ["me"] }]);
  });

  it("adds several costs in one go and takes all of them back in one go", async () => {
    const { actions, getState, cost } = await setup();
    const before = actions.addExpense(cost("Rent", 90_000));
    const ids = actions.addExpenses([cost("Groceries", 12_000, "groceries"), cost("Dog", 3_000, "own")]);
    expect(getState().expenses.map((e) => [e.id, e.title])).toEqual([[ids[0], "Groceries"], [ids[1], "Dog"], [before, "Rent"]]);
    actions.deleteExpenses(ids);
    expect(getState().expenses.map((e) => e.id)).toEqual([before]);
  });

  it("keeps the goals when the plan changes, and lets go of the one whose line is gone", async () => {
    const { actions, budget, sp } = await setup();
    actions.setBudget(sp, "EUR", 0, lines);
    expect(budget()).not.toHaveProperty("goals"); // nothing to say about goals until there is one
    actions.setGoals(sp, [{ id: "1", capMinor: 120_000 }, { id: "2", line: "groceries", capMinor: 35_000 }, { id: "3", line: "own", capMinor: 4_000 }]);
    actions.setBudget(sp, "EUR", 0, [{ ...lines[1], id: "new", plannedMinor: 45_000 }, lines[0]]);
    expect(budget()).toMatchObject({ monthlyMinor: 135_000, goals: [{ id: "1", capMinor: 120_000 }, { id: "2", line: "groceries", capMinor: 35_000 }] });
    expect(budget()!.goals).toHaveLength(2);
  });

  it("the open budget sheet saves only what was changed in it: what somebody made different meanwhile stays (WCW-268)", async () => {
    const { actions, budget, sp } = await setup();
    const [rent, food, own] = lines, trips = { id: "t", name: "Trips", plannedMinor: 20_000 };
    actions.setBudget(sp, "EUR", 0, lines);
    actions.setGoals(sp, [{ id: "1", line: "own", capMinor: 4_000 }]);
    const opened = budget()!;
    // Meanwhile: more rent, a new category, no dog, a goal.
    actions.setBudget(sp, "EUR", 0, [{ ...rent, plannedMinor: 95_000 }, food, trips]);
    actions.setGoals(sp, [{ id: "2", capMinor: 130_000 }]);
    actions.setBudget(sp, "EUR", 0, [rent, { ...food, plannedMinor: 45_000 }, own], opened);
    expect(budget()).toMatchObject({ monthlyMinor: 160_000, categories: [{ ...rent, plannedMinor: 95_000 }, { ...food, plannedMinor: 45_000 }, trips], goals: [{ id: "2", capMinor: 130_000 }] });
    // Nothing changed in it: nothing changes.
    actions.setBudget(sp, "EUR", 0, lines, opened);
    expect(budget()).toMatchObject({ monthlyMinor: 160_000, categories: [{ plannedMinor: 95_000 }, { plannedMinor: 45_000 }, trips] });
  });

  it("removed in the sheet is removed, and a sheet saved after somebody removed the budget is the new one (WCW-268)", async () => {
    const { actions, budget, sp } = await setup();
    actions.setBudget(sp, "EUR", 0, lines);
    const opened = budget()!;
    actions.setBudget(sp, "EUR", 0, [{ ...lines[0], plannedMinor: 95_000 }, lines[1]]);
    actions.setBudget(sp, "EUR", 0, lines.map((c) => ({ ...c, plannedMinor: 0 })), opened);
    expect(budget()!.monthlyMinor).toBe(0);
    actions.setBudget(sp, "EUR", 0, [lines[0], { ...lines[1], plannedMinor: 45_000 }], opened);
    expect(budget()).toMatchObject({ monthlyMinor: 135_000, categories: [lines[0], { ...lines[1], plannedMinor: 45_000 }] });
  });

  it("an amount in another currency is another goal: they go when the currency changes", async () => {
    const { actions, budget, sp } = await setup();
    actions.setBudget(sp, "EUR", 0, lines);
    actions.setGoals(sp, [{ id: "2", line: "groceries", capMinor: 35_000 }]);
    actions.setBudget(sp, "CZK", 0, lines);
    expect(budget()!.goals).toEqual([]);
  });

  it("removing the budget removes its goals, and Undo brings both back", async () => {
    const { actions, budget, sp } = await setup();
    actions.setBudget(sp, "EUR", 0, lines);
    actions.setGoals(sp, [{ id: "2", line: "groceries", capMinor: 35_000 }]);
    const was = budget()!;
    actions.setBudget(sp, "EUR", 0, []);
    expect(budget()).toMatchObject({ monthlyMinor: 0, goals: [] });
    actions.restoreBudget(was);
    expect(budget()).toMatchObject({ monthlyMinor: 135_000, categories: lines, goals: was.goals });
  });

  it("a cost somebody changed or deleted while its form was open is not added a second time (WCW-234)", async () => {
    const { actions, getState, cost } = await setup();
    const id = actions.addExpense(cost("Dinner", 5_000));
    storage.setItem(KEY, JSON.stringify({ ...getState(), expenses: [{ ...cost("Dinner", 5_600), id: "theirs" }] })); // saved by another window a moment ago
    expect(actions.replaceExpense(id, cost("Dinner", 5_500))).toBeUndefined();
    expect(getState().expenses.map((e) => [e.id, e.totalMinor])).toEqual([["theirs", 5_600]]);
  });

  it("a category made up while adding a cost joins the budget: the month's total and its goals stay, and Undo takes only it (WCW-244)", async () => {
    const { actions, budget, sp } = await setup();
    actions.setBudget(sp, "EUR", 0, lines);
    actions.setGoals(sp, [{ id: "1", capMinor: 120_000 }, { id: "2", line: "own", capMinor: 4_000 }]);
    const made = actions.addCategories(sp, [{ name: "Garden" }, { name: "Fun", preset: "fun" }, { name: "dog" }]);
    expect(made).toEqual({ keys: [expect.any(String), "fun", "own"], added: [made.keys[0], expect.any(String)] });
    expect(budget()).toMatchObject({ monthlyMinor: 135_000, categories: [...lines, { id: made.added[0], name: "Garden", plannedMinor: 0 }, { id: made.added[1], name: "Fun", plannedMinor: 0, preset: "fun" }] });
    expect(budget()!.goals).toHaveLength(2);
    // What somebody else changed in the meantime stays.
    actions.setBudget(sp, "EUR", 0, [...budget()!.categories!.slice(1), { id: "new", name: "Trips", plannedMinor: 20_000 }]);
    actions.removeCategories(sp, made.added);
    expect(budget()).toMatchObject({ monthlyMinor: 65_000, categories: [lines[1], lines[2], { id: "new", name: "Trips", plannedMinor: 20_000 }] });
    expect(budget()!.goals).toEqual([{ id: "1", capMinor: 120_000 }, { id: "2", line: "own", capMinor: 4_000 }]);
  });

  it("a category somebody planned an amount for in the meantime stays when the cost is undone (WCW-244)", async () => {
    const { actions, budget, sp } = await setup();
    actions.setBudget(sp, "EUR", 0, lines);
    const { added } = actions.addCategories(sp, [{ name: "Garden" }]);
    actions.setBudget(sp, "EUR", 0, budget()!.categories!.map((c) => (c.id === added[0] ? { ...c, plannedMinor: 7_000 } : c)));
    actions.removeCategories(sp, added);
    expect(budget()).toMatchObject({ monthlyMinor: 142_000 });
    expect(budget()!.categories).toHaveLength(4);
  });

  it("a category another cost has found its way to stays as well (WCW-244)", async () => {
    const { actions, budget, sp, cost } = await setup();
    actions.setBudget(sp, "EUR", 0, lines);
    const { keys, added } = actions.addCategories(sp, [{ name: "Garden" }]);
    const other = actions.addExpense(cost("Seeds", 900, keys[0]!));
    actions.removeCategories(sp, added);
    expect(budget()!.categories).toHaveLength(4);
    actions.deleteExpense(other);
    actions.removeCategories(sp, added);
    expect(budget()!.categories).toEqual(lines);
  });

  it("no category without a budget to put it in, and none beyond eight (WCW-244)", async () => {
    const { actions, budget, sp } = await setup();
    expect(actions.addCategories(sp, [{ name: "Garden" }])).toEqual({ keys: [null], added: [] });
    expect(budget()).toBeUndefined();
    actions.setBudget(sp, "EUR", 0, Array.from({ length: 8 }, (_, i) => ({ id: `l${i}`, name: `Line ${i}`, plannedMinor: 100 })));
    const before = budget();
    expect(actions.addCategories(sp, [{ name: "Garden" }])).toEqual({ keys: [null], added: [] });
    expect(budget()).toBe(before); // nothing to save, nothing to send
  });

  it("no goals without a budget", async () => {
    const { actions, budget, sp } = await setup();
    actions.setGoals(sp, [{ id: "1", capMinor: 120_000 }]);
    expect(budget()).toBeUndefined();
  });
});

describe("closing a poll and opening it again (WCW-251)", () => {
  const start = Date.parse("2026-12-18T18:00:00Z"), hour = 3_600_000;
  async function setup(deadline?: string) {
    const { actions, getState } = await import("./store");
    actions.importJSON(JSON.stringify({ v: 1, profile, spaces: [{ id: "s1", name: "Us", kind: "couple", owner: "me", members: [{ id: "me", name: "X" }, { id: "sam", name: "Sam" }], createdAt: 0 }] }));
    const id = actions.addPoll("s1", "Dinner?", [{ label: "Fri", start, end: start + hour }, { label: "Pizza" }], deadline);
    const [fri, pizza] = getState().polls[0].options;
    return { actions, getState, id, fri, pizza, poll: () => getState().polls[0], plans: () => getState().events.map((e) => e.title) };
  }

  it("takes away every plan made from it, also when the poll has forgotten which one was its own; other plans stay", async () => {
    const { actions, getState, id, fri, poll, plans } = await setup();
    actions.addEvent({ spaceId: "s1", title: "Cinema", start, end: start + hour, allDay: false });
    actions.confirmPoll(id, fri.id);
    const { eventId: _lost, ...rest } = poll();
    void _lost;
    actions.put("polls", rest as ReturnType<typeof poll>);
    actions.restore("events", { ...getState().events[1], id: "second" });
    expect(plans()).toEqual(["Cinema", "Dinner", "Dinner"]);
    const back = actions.reopenPoll(id)!;
    expect(plans()).toEqual(["Cinema"]);
    back();
    expect(plans()).toEqual(["Cinema", "Dinner", "Dinner"]);
    expect(poll()).toEqual(rest);
  });

  it("says whether this closed it: somebody may have been faster", async () => {
    const { actions, id, fri, pizza, poll, plans } = await setup();
    expect(actions.confirmPoll(id, pizza.id)).toBe(true);
    expect(actions.confirmPoll(id, fri.id)).toBe(false);
    expect([poll().confirmedOptionId, plans()]).toEqual([pizza.id, []]);
  });

  it("Undo of opening it leaves alone what somebody closed it with meanwhile", async () => {
    const { actions, id, fri, pizza, poll, plans } = await setup();
    actions.confirmPoll(id, fri.id);
    const back = actions.reopenPoll(id)!;
    actions.confirmPoll(id, pizza.id);
    back();
    expect([poll().confirmedOptionId, plans()]).toEqual([pizza.id, []]);
  });

  it("Undo of opening it brings no plan back without its poll, or without the answer it was closed with", async () => {
    const { actions, getState, id, fri, plans } = await setup();
    actions.confirmPoll(id, fri.id);
    const back = actions.reopenPoll(id)!;
    actions.editPoll(id, "Dinner?", [{ from: getState().polls[0].options[1].id, label: "Pizza" }, { label: "Pasta" }]);
    const edited = getState().polls;
    back();
    expect([getState().polls, plans()]).toEqual([edited, []]);
    actions.deletePoll(id);
    back();
    expect([getState().polls, plans()]).toEqual([[], []]);
  });

  it("closing it takes away a plan left from before, with a time or without", async () => {
    for (const pick of [0, 1]) {
      vi.resetModules();
      const { actions, getState, id, fri, poll } = await setup();
      actions.confirmPoll(id, fri.id);
      const plan = getState().events[0];
      actions.reopenPoll(id);
      actions.restore("events", { ...plan, id: "left" }); // a phone that hadn't heard sent it up again
      expect(actions.confirmPoll(id, poll().options[pick].id)).toBe(true);
      expect(getState().events.map((e) => e.id)).toEqual(pick === 0 ? [poll().eventId] : []);
    }
  });

  it("Undo of a changed poll does nothing once somebody closed it, or deleted it", async () => {
    const { actions, getState, id, fri, poll, plans } = await setup();
    const before = poll();
    actions.suggestPollOption(id, "Pasta");
    const after = poll();
    actions.putPollBack(before, after);
    expect(poll()).toEqual(before);
    actions.confirmPoll(id, fri.id);
    const closed = poll();
    actions.putPollBack(before, after);
    expect([poll(), plans()]).toEqual([closed, ["Dinner"]]);
    actions.deletePoll(id);
    actions.putPollBack(before, after);
    expect(getState().polls).toEqual([]);
  });

  it("a closing date that has passed goes, or nobody could vote; one still to come stays", async () => {
    const { todayISO } = await import("./dates");
    const past = await setup("2020-01-01");
    past.actions.confirmPoll(past.id, past.pizza.id);
    const closed = past.poll();
    const back = past.actions.reopenPoll(past.id)!;
    expect(past.poll()).not.toHaveProperty("deadline");
    back();
    expect(past.poll()).toEqual(closed);

    vi.resetModules();
    const today = await setup(todayISO());
    today.actions.confirmPoll(today.id, today.pizza.id);
    today.actions.reopenPoll(today.id);
    expect(today.poll().deadline).toBe(todayISO());

    vi.resetModules();
    const slip = await setup("2020-01-01");
    const before = slip.poll();
    slip.actions.confirmPoll(slip.id, slip.pizza.id);
    slip.actions.reopenPoll(slip.id, true); // Undo of closing it: as it was, its date too
    expect(slip.poll()).toEqual(before);
  });
});

describe("another window of the app (WCW-233)", () => {
  it("a change here builds on what another window saved a moment ago, and the screens hear of it once", async () => {
    vi.stubGlobal("window", { addEventListener() {}, removeEventListener() {} });
    const { actions, getState, latestState, subscribe } = await import("./store");
    actions.importJSON(JSON.stringify({ v: 1, profile, spaces: [{ id: "s1", name: "Home", kind: "personal", owner: "me", members: [{ id: "me", name: "X" }], createdAt: 0 }] }));
    let told = 0;
    subscribe(() => { told++; });
    const here = getState();
    expect([latestState() === here, told]).toEqual([true, 0]); // nothing new: the same copy, and no screen draws again
    storage.setItem(KEY, JSON.stringify({ ...here, profile: { ...here.profile, name: "Alex" } }));
    expect([latestState().profile.name, told]).toEqual(["Alex", 1]);
    expect([latestState().profile.name, told]).toEqual(["Alex", 1]);
    actions.addShopping("s1", ["Milk"]);
    const { profile: p, shopping } = JSON.parse(storage.getItem(KEY)!) as ReturnType<typeof getState>;
    expect([p.name, shopping.map((x) => x.title)]).toEqual(["Alex", ["Milk"]]);
    vi.unstubAllGlobals();
  });
});
