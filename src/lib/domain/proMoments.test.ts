import { describe, expect, it } from "vitest";
import {
  ANY_GAP_MS, PAUSE_MS, afterClosed, afterShown, freshState, openAllowed, parseMomentState, pickMoment,
  type MomentInput, type SpaceFacts,
} from "./proMoments";

const H = 60 * 60 * 1000;
const D = 24 * H;
const T0 = Date.UTC(2026, 11, 16, 12);

const space = (o: Partial<SpaceFacts> = {}): SpaceFacts => ({
  id: "g1", shared: true, canBuy: true, paid: false, canStartTrial: true, trial: null, joinedPeople: 1, ...o,
});
const input = (o: Partial<MomentInput> = {}): MomentInput => ({
  now: T0, state: freshState(T0), spaces: [space()], onboarded: true, busy: false, ...o,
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
    const off = { welcome: false, joined: true, open: false, trial_ending: true, trial_ended: true };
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
      .toEqual({ firstSeen: 5, lastAt: null, once: ["a"], opens: [7], notNows: 0, pausedUntil: null });
  });
});
