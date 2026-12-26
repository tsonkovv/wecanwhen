import { describe, expect, it } from "vitest";
import { forget, linkKey, markAnswered, NUDGE_AFTER_MS, readSent, rememberSent, waitingOn } from "./togetherSent";
import { emptyWeek, type Together } from "./together";

const solo: Together = { v: 1, week: "2026-12-21", people: [{ name: "Alex", free: emptyWeek() }] };
const both: Together = { ...solo, people: [...solo.people, { name: "Sam", free: emptyWeek() }] };
const T0 = Date.UTC(2026, 11, 21, 9);

describe("togetherSent", () => {
  it("keys a link by first day, span and sender, not by who answered", () => {
    expect(linkKey(solo)).toBe(linkKey(both));
    expect(linkKey({ ...solo, span: "weekends" })).not.toBe(linkKey(solo));
  });

  it("waits quietly for a day, then nudges", () => {
    const list = rememberSent([], solo, "abc", T0);
    expect(list[0].until).toBe("2026-12-27");
    expect(waitingOn(list, T0 + 3_600_000, "2026-12-21")).toMatchObject({ nudge: false, hours: 1 });
    expect(waitingOn(list, T0 + NUDGE_AFTER_MS, "2026-12-22")).toMatchObject({ nudge: true, hours: 24 });
  });

  it("re-sharing keeps the first send time", () => {
    const a = rememberSent([], solo, "abc", T0);
    const b = rememberSent(a, solo, "abc2", T0 + 5_000);
    expect(b).toHaveLength(1);
    expect(b[0]).toMatchObject({ at: T0, code: "abc2" });
  });

  it("a copied link is copied, not sent, until it goes through the share sheet (WCW-248)", () => {
    const copied = rememberSent([], solo, "abc", T0, "copied");
    expect(copied[0]).toMatchObject({ at: T0, copied: true });
    // Copied once more: still copied, since the first time.
    expect(rememberSent(copied, solo, "abc", T0 + 9_000, "copied")[0]).toMatchObject({ at: T0, copied: true });
    // Shared now: sent, from now on.
    const sent = rememberSent(copied, solo, "abc", T0 + 60_000, "shared");
    expect(sent[0]).toMatchObject({ at: T0 + 60_000 });
    expect(sent[0].copied).toBeUndefined();
    // Copying a link that was sent doesn't take that back.
    expect(rememberSent(sent, solo, "abc", T0 + 90_000, "copied")[0]).toEqual(sent[0]);
    // It is kept, and one from before this version was "sent".
    expect(readSent(JSON.stringify(copied))[0].copied).toBe(true);
  });

  it("stops waiting once an answer is opened, and ignores the sender's own link", () => {
    const list = rememberSent([], solo, "abc", T0);
    expect(markAnswered(list, solo, "abc", T0)).toEqual(list);
    expect(waitingOn(markAnswered(list, both, "def", T0 + 1), T0 + NUDGE_AFTER_MS, "2026-12-22")).toBeNull();
  });

  it("an answered link is the one that came back, also after its first version is sent to one more person (WCW-248)", () => {
    const answered = markAnswered(rememberSent([], solo, "abc", T0), both, "def", T0 + 1);
    expect(answered[0]).toMatchObject({ code: "def", answeredAt: T0 + 1 });
    expect(rememberSent(answered, solo, "abc", T0 + 2)[0].code).toBe("def");
    expect(markAnswered(answered, both, "ghi", T0 + 3)[0]).toMatchObject({ code: "ghi", answeredAt: T0 + 1 });
  });

  it("forgets links whose week is over, and on request", () => {
    const list = rememberSent([], solo, "abc", T0);
    expect(waitingOn(list, T0, "2026-12-28")).toBeNull();
    expect(forget(list, linkKey(solo))).toEqual([]);
  });

  it("reads only well-formed entries", () => {
    expect(readSent("nope")).toEqual([]);
    expect(readSent(JSON.stringify([{ code: "a", key: "k", at: 1, until: "2026-12-27" }, { code: 1 }]))).toHaveLength(1);
  });
});
