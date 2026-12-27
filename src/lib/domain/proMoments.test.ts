import { describe, expect, it } from "vitest";
import {
  AHA_ONLY, MOMENTS_ON, TRIGGER_GAP_MS, TRIGGER_PAUSE_MS, closeWaitMs, momentsFor, pickTrigger, proTriggersOn,
  type TriggerInput,
  ANY_GAP_MS, D93_MOMENTS, PAUSE_MS, afterClosed, afterShown, freshState, openAllowed, parseMomentState, pickMoment,
  GIFT_ENDING_DAYS, rememberGifts, ONE_PAID_SPACE_PER_PERSON, SPACE_CAP_KEY, spaceCapChoices,
  type MomentInput, type SpaceFacts,
} from "./proMoments";

const H = 60 * 60 * 1000;
const D = 24 * H;
const T0 = Date.UTC(2026, 11, 16, 12);

const space = (o: Partial<SpaceFacts> = {}): SpaceFacts => ({
  id: "g1", shared: true, canBuy: true, paid: false, canStartTrial: true, trial: null, joinedPeople: 1, ...o,
});
const input = (o: Partial<MomentInput> = {}): MomentInput => ({
  now: T0, state: freshState(T0), spaces: [space()], onboarded: true, busy: false, on: D93_MOMENTS, ...o,
});

describe("pickMoment", () => {
  it("offers the free trial right after setup (welcome)", () => {
    expect(pickMoment(input())).toEqual({ moment: "welcome", spaceId: "g1", offer: "trial" });
  });

  it("stays quiet before setup, while busy, for members who can't buy, paid and personal spaces", () => {
    expect(pickMoment(input({ onboarded: false }))).toBeNull();
    expect(pickMoment(input({ busy: true }))).toBeNull();
    expect(pickMoment(input({ spaces: [space({ canBuy: false })] }))).toBeNull();
    expect(pickMoment(input({ spaces: [space({ paid: true })] }))).toBeNull();
    expect(pickMoment(input({ spaces: [space({ shared: false })] }))).toBeNull();
  });

  it("shows at most one unasked sheet a day", () => {
    const st = afterShown(freshState(T0), { moment: "welcome", spaceId: "g1", offer: "trial" }, T0);
    const two = [space(), space({ id: "g2" })];
    expect(pickMoment(input({ state: st, spaces: two, now: T0 + H }))).toBeNull();
    expect(pickMoment(input({ state: st, spaces: two, now: T0 + ANY_GAP_MS }))?.spaceId).toBe("g2");
  });

  it("welcome once per space, then joined once the first person joins", () => {
    let st = afterShown(freshState(T0), { moment: "welcome", spaceId: "g1", offer: "trial" }, T0);
    const now = T0 + D;
    expect(pickMoment(input({ state: st, now }))).toBeNull(); // nobody joined; the open reminder waits 5 days after any sheet
    const joined = pickMoment(input({ state: st, now, spaces: [space({ joinedPeople: 2 })] }));
    expect(joined).toEqual({ moment: "joined", spaceId: "g1", offer: "trial" });
    st = afterShown(st, joined!, now);
    expect(pickMoment(input({ state: st, now: now + D, spaces: [space({ joinedPeople: 3 })] }))?.moment).not.toBe("joined");
  });

  it("no welcome or joined once a trial ran; trial ending on day 5, then ended", () => {
    const st = { ...freshState(T0), once: ["welcome:g1"] };
    const ends = T0 + 2 * D;
    expect(pickMoment(input({ state: st, spaces: [space({ canStartTrial: false, trial: { endsAt: T0 + 5 * D }, joinedPeople: 2 })] }))).toBeNull();
    expect(pickMoment(input({ state: st, spaces: [space({ canStartTrial: false, trial: { endsAt: ends } })] })))
      .toEqual({ moment: "trial_ending", spaceId: "g1", offer: "plans", daysLeft: 2 });
    expect(pickMoment(input({ state: st, now: ends + H, spaces: [space({ canStartTrial: false, trial: { endsAt: ends } })] })))
      .toEqual({ moment: "trial_ended", spaceId: "g1", offer: "plans" });
    // A week after the end the ended sheet is gone; the open reminder may take over.
    const late = pickMoment(input({ state: st, now: ends + 8 * D, spaces: [space({ canStartTrial: false, trial: { endsAt: ends } })] }));
    expect(late).toEqual({ moment: "open", spaceId: "g1", offer: "plans" });
  });

  it("respects moments that are switched off", () => {
    const off = { ...D93_MOMENTS, welcome: false, open: false };
    expect(pickMoment(input({ on: off }))).toBeNull();
  });
});

describe("open reminder caps", () => {
  it("not in the first day, then every 5 days, max 3 in 30 days", () => {
    let st = freshState(T0);
    expect(openAllowed(st, T0 + 12 * H)).toBe(false);
    expect(openAllowed(st, T0 + D)).toBe(true);
    const pick = { moment: "open" as const, spaceId: "g1", offer: "plans" as const };
    st = afterShown(st, pick, T0 + D);
    expect(openAllowed(st, T0 + 5 * D)).toBe(false);
    expect(openAllowed(st, T0 + 6 * D)).toBe(true);
    st = afterShown(st, pick, T0 + 6 * D);
    st = afterShown(st, pick, T0 + 11 * D);
    expect(openAllowed({ ...st, lastAt: null }, T0 + 16 * D)).toBe(false);
    expect(openAllowed(st, T0 + 16 * D)).toBe(false); // 3 in the last 30 days
    expect(openAllowed(st, T0 + 31 * D + H)).toBe(true);
  });

  it("two Not now in a row pause it for 21 days; a yes resets the count", () => {
    const pick = { moment: "open" as const, spaceId: "g1", offer: "plans" as const };
    let st = afterClosed(freshState(T0), pick, "later", T0);
    expect(st.notNows).toBe(1);
    expect(afterClosed(st, pick, "go", T0).notNows).toBe(0);
    st = afterClosed(st, pick, "later", T0 + D);
    expect(st.pausedUntil).toBe(T0 + D + PAUSE_MS);
    expect(openAllowed({ ...st, firstSeen: T0 - 10 * D }, T0 + 10 * D)).toBe(false);
    expect(openAllowed({ ...st, firstSeen: T0 - 10 * D }, T0 + D + PAUSE_MS)).toBe(true);
  });

  it("Not now on a once moment changes nothing else", () => {
    const st = freshState(T0);
    expect(afterClosed(st, { moment: "welcome", spaceId: "g1", offer: "trial" }, "later", T0)).toBe(st);
  });
});

describe("parseMomentState", () => {
  it("survives junk", () => {
    expect(parseMomentState(null, T0)).toEqual(freshState(T0));
    expect(parseMomentState("{", T0)).toEqual(freshState(T0));
    expect(parseMomentState(JSON.stringify({ firstSeen: 5, once: ["a", 3], opens: ["x", 7], notNows: -2 }), T0))
      .toEqual({ firstSeen: 5, lastAt: null, once: ["a"], opens: [7], notNows: 0, pausedUntil: null, triggers: {}, triggerNotNows: {}, triggerPaused: {} });
  });
});

describe("contextual triggers (WCW-189)", () => {
  const team = (o: Partial<SpaceFacts> = {}) => space({ hadTime: true, joinedPeople: 2, ...o });
  const tin = (o: Partial<TriggerInput> = {}): TriggerInput => ({
    now: T0, state: freshState(T0), trigger: "kept", spaces: [team()], markedTime: true, shownThisVisit: false, busy: false, ...o,
  });

  it("offers the trial for the space where the aha happened", () => {
    expect(pickTrigger(tin({ spaceId: "g1" }))).toEqual({ moment: "kept", spaceId: "g1", offer: "trial" });
    expect(pickTrigger(tin({ trigger: "rota" }))).toEqual({ moment: "rota", spaceId: "g1", offer: "trial" });
    expect(pickTrigger(tin({ spaces: [team({ canStartTrial: false, trial: { endsAt: T0 - D } })] }))?.offer).toBe("plans");
  });

  it("max one offer per visit, never while busy, never before time is marked", () => {
    expect(pickTrigger(tin({ shownThisVisit: true }))).toBeNull();
    expect(pickTrigger(tin({ busy: true }))).toBeNull();
    expect(pickTrigger(tin({ markedTime: false }))).toBeNull();
  });

  it("grandfathered: paid spaces, running trials, members who can't buy and personal spaces never see it", () => {
    expect(pickTrigger(tin({ spaces: [team({ paid: true })] }))).toBeNull();
    expect(pickTrigger(tin({ spaces: [team({ trial: { endsAt: T0 + D } })] }))).toBeNull();
    expect(pickTrigger(tin({ spaces: [team({ canBuy: false })] }))).toBeNull();
    expect(pickTrigger(tin({ spaces: [team({ shared: false })] }))).toBeNull();
  });

  it("kept, rota and sunday need a first time together; a limit doesn't", () => {
    expect(pickTrigger(tin({ spaces: [team({ hadTime: false })] }))).toBeNull();
    expect(pickTrigger(tin({ trigger: "limit", spaces: [team({ hadTime: false })] }))?.moment).toBe("limit");
  });

  it("a named space that can't take it gives nothing (no offer for another space)", () => {
    expect(pickTrigger(tin({ spaceId: "g2", spaces: [team(), team({ id: "g2", paid: true })] }))).toBeNull();
  });

  it("the same trigger once per space per gap", () => {
    const st = afterShown(freshState(T0), { moment: "kept", spaceId: "g1", offer: "trial" }, T0);
    expect(pickTrigger(tin({ state: st, now: T0 + D }))).toBeNull();
    expect(pickTrigger(tin({ state: st, now: T0 + D, trigger: "sunday" }))?.moment).toBe("sunday");
    expect(pickTrigger(tin({ state: st, now: T0 + TRIGGER_GAP_MS.kept }))?.moment).toBe("kept");
    // A trigger doesn't use up the daily slot of the scheduled sheets.
    expect(st.lastAt).toBeNull();
  });

  it("two Not now in a row pause that trigger for 30 days; going on resets", () => {
    const pick = { moment: "kept" as const, spaceId: "g1", offer: "trial" as const };
    let st = afterClosed(freshState(T0), pick, "later", T0);
    expect(st.triggerPaused.kept).toBeUndefined();
    st = afterClosed(st, pick, "later", T0);
    expect(st.triggerPaused.kept).toBe(T0 + TRIGGER_PAUSE_MS);
    expect(pickTrigger(tin({ state: st, now: T0 + 20 * D }))).toBeNull();
    expect(pickTrigger(tin({ state: st, now: T0 + 20 * D, trigger: "rota" }))?.moment).toBe("rota");
    expect(pickTrigger(tin({ state: st, now: T0 + TRIGGER_PAUSE_MS }))?.moment).toBe("kept");
    const once = afterClosed(freshState(T0), pick, "later", T0);
    expect(afterClosed(once, pick, "go", T0).triggerNotNows.kept).toBe(0);
  });

  it("a trigger switched off stays quiet (kill rule)", () => {
    expect(pickTrigger(tin({ on: { ...MOMENTS_ON, kept: false } }))).toBeNull();
  });

  it("aha only: early moments off, X works at once; rollback brings D93 back", () => {
    expect(AHA_ONLY).toBe(true);
    expect(momentsFor(true).welcome || momentsFor(true).open || momentsFor(true).joined).toBe(false);
    expect(momentsFor(true).trial_ending && momentsFor(true).kept).toBe(true);
    expect(momentsFor(false)).toEqual(D93_MOMENTS);
    expect(momentsFor(false).kept).toBe(false);
    expect(closeWaitMs(true)).toBe(0);
    expect(closeWaitMs(false)).toBe(3000);
    expect(pickMoment(input({ on: momentsFor(true) }))).toBeNull(); // no welcome sheet after setup
  });

  it("flag: on unless off", () => {
    expect(proTriggersOn(undefined)).toBe(true);
    expect(proTriggersOn("off")).toBe(false);
    expect(proTriggersOn("0")).toBe(false);
    expect(proTriggersOn("on")).toBe(true);
  });

  it("old device records load with empty trigger fields; junk is dropped", () => {
    const st = parseMomentState(JSON.stringify({ firstSeen: T0, once: [] }), T0);
    expect(st.triggers).toEqual({});
    const st2 = parseMomentState(JSON.stringify({ firstSeen: T0, triggers: { "kept:g1": T0, bad: "x" }, triggerPaused: { kept: T0, nope: 1 } }), T0);
    expect(st2.triggers).toEqual({ "kept:g1": T0 });
    expect(st2.triggerPaused).toEqual({ kept: T0 });
  });
});

describe("third shared space (WCW-202, WCW-D120 M3)", () => {
  const mine = (o: Partial<SpaceFacts> = {}) => space({ owned: true, hadTime: false, ...o });
  const tin = (o: Partial<TriggerInput> = {}): TriggerInput => ({
    now: T0, state: freshState(T0), trigger: "space_cap", spaces: [mine(), mine({ id: "g2" })], markedTime: true, shownThisVisit: false, busy: false, ...o,
  });

  it("offers Pro (never the trial: only paid Pro stops a space counting) on one of your Free spaces", () => {
    expect(pickTrigger(tin())).toEqual({ moment: "space_cap", spaceId: "g1", offer: "plans" });
    expect(MOMENTS_ON.space_cap).toBe(true);
    expect(D93_MOMENTS.space_cap).toBe(false); // rollback flag: gone
  });

  it("choices: spaces you run, Free, not in a running trial; company not needed", () => {
    const spaces = [mine(), mine({ id: "g2", trial: { endsAt: T0 + D } }), mine({ id: "g3", paid: true }), space({ id: "g4", owned: false }), mine({ id: "g5", shared: false }), mine({ id: "g6" })];
    expect(spaceCapChoices(spaces, T0).map((x) => x.id)).toEqual(["g1", "g6"]);
    expect(pickTrigger(tin({ spaces: [mine({ trial: { endsAt: T0 + D } })] }))).toBeNull();
    expect(pickTrigger(tin({ spaces: [mine({ trial: { endsAt: T0 - D } })] }))?.spaceId).toBe("g1");
  });

  it("also for someone who already pays for a space they run (Pro per space, WCW-D120 M2 b)", () => {
    expect(ONE_PAID_SPACE_PER_PERSON).toBe(false);
    // The paid space is not offered again; the free ones are.
    expect(pickTrigger(tin({ spaces: [mine(), mine({ id: "g2", paid: true }), mine({ id: "g3" })] }))?.spaceId).toBe("g1");
    expect(spaceCapChoices([mine(), mine({ id: "g2", paid: true }), mine({ id: "g3" })], T0).map((x) => x.id)).toEqual(["g1", "g3"]);
    // A space someone else runs and pays for doesn't stop it either.
    expect(pickTrigger(tin({ spaces: [mine(), space({ id: "g2", owned: false, paid: true })] }))?.spaceId).toBe("g1");
  });

  it("usual rules: once a week whichever space was shown, two Not now pause it, one per visit, time marked first", () => {
    const st = afterShown(freshState(T0), { moment: "space_cap", spaceId: "g1", offer: "plans" }, T0);
    expect(st.triggers[SPACE_CAP_KEY]).toBe(T0);
    expect(pickTrigger(tin({ state: st, now: T0 + D }))).toBeNull();
    expect(pickTrigger(tin({ state: st, now: T0 + D, spaces: [mine({ id: "g9" })] }))).toBeNull();
    expect(pickTrigger(tin({ state: st, now: T0 + TRIGGER_GAP_MS.space_cap }))?.moment).toBe("space_cap");
    const pick = { moment: "space_cap" as const, spaceId: "g1", offer: "plans" as const };
    const paused = afterClosed(afterClosed(freshState(T0), pick, "later", T0), pick, "later", T0);
    expect(pickTrigger(tin({ state: paused, now: T0 + 20 * D }))).toBeNull();
    expect(pickTrigger(tin({ shownThisVisit: true }))).toBeNull();
    expect(pickTrigger(tin({ markedTime: false }))).toBeNull();
    expect(pickTrigger(tin({ on: { ...MOMENTS_ON, space_cap: false } }))).toBeNull();
  });

  it("the device record keeps the space_cap pause and gap", () => {
    const st = parseMomentState(JSON.stringify({ firstSeen: T0, triggers: { [SPACE_CAP_KEY]: T0 }, triggerPaused: { space_cap: T0 + D } }), T0);
    expect(st.triggers[SPACE_CAP_KEY]).toBe(T0);
    expect(st.triggerPaused.space_cap).toBe(T0 + D);
  });
});

describe("gifted Pro (WCW-194)", () => {
  const gifted = (endsIn: number, o: Partial<SpaceFacts> = {}) => space({ paid: true, canStartTrial: false, giftEndsAt: T0 + endsIn, ...o });

  it("gives a heads-up once, 14 days before the gift ends, to whoever runs the space", () => {
    expect(pickMoment(input({ spaces: [gifted(GIFT_ENDING_DAYS * D + H)] }))).toBeNull();
    const p = pickMoment(input({ spaces: [gifted(GIFT_ENDING_DAYS * D - H)] }));
    expect(p).toEqual({ moment: "gift_ending", spaceId: "g1", offer: "plans", daysLeft: 14, endsAt: T0 + GIFT_ENDING_DAYS * D - H });
    const after = afterShown(freshState(T0), p!, T0);
    expect(pickMoment(input({ now: T0 + 2 * D, state: after, spaces: [gifted(GIFT_ENDING_DAYS * D - H)] }))).toBeNull();
    expect(pickMoment(input({ spaces: [gifted(5 * D, { canBuy: false })] }))).toBeNull();
    expect(pickMoment(input({ spaces: [gifted(5 * D, { shared: false })] }))).toBeNull();
    expect(pickMoment(input({ spaces: [gifted(5 * D)], on: { ...D93_MOMENTS, gift_ending: false } }))).toBeNull();
  });

  it("counts the last day as one", () => {
    expect(pickMoment(input({ spaces: [gifted(3 * H)] }))?.daysLeft).toBe(1);
  });

  it("says the gift ended within a week, once, using the remembered end date", () => {
    const remembered = rememberGifts(freshState(T0), [gifted(D)]);
    expect(remembered.gifts).toEqual({ g1: T0 + D });
    expect(rememberGifts(remembered, [gifted(D)])).toBe(remembered);
    const free = space({ canStartTrial: false });
    const now = T0 + 3 * D;
    const p = pickMoment(input({ now, state: remembered, spaces: [free] }));
    expect(p).toEqual({ moment: "gift_ended", spaceId: "g1", offer: "plans" });
    expect(pickMoment(input({ now: now + 2 * D, state: afterShown(remembered, p!, now), spaces: [free] }))).toBeNull();
    expect(pickMoment(input({ now: T0 + 9 * D, state: remembered, spaces: [free] }))?.moment).not.toBe("gift_ended");
    expect(pickMoment(input({ now, state: remembered, spaces: [space({ paid: true })] }))).toBeNull();
  });

  it("keeps gift dates through the saved state and drops junk", () => {
    const st = parseMomentState(JSON.stringify({ firstSeen: T0, gifts: { g1: T0, bad: "x" } }), T0);
    expect(st.gifts).toEqual({ g1: T0 });
    expect(parseMomentState(JSON.stringify({ firstSeen: T0 }), T0).gifts).toBeUndefined();
  });

  it("is on in both moment sets", () => {
    expect(MOMENTS_ON.gift_ending && MOMENTS_ON.gift_ended && D93_MOMENTS.gift_ending && D93_MOMENTS.gift_ended).toBe(true);
  });
});
