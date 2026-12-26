import { describe, expect, it } from "vitest";
import { entryOf, forget, linkKey, markAnswered, NUDGE_AFTER_MS, readSent, rememberSent, sameLink, waitingOn } from "./togetherSent";
import { emptyWeek, encodeTogether, withIdeas, withPerson, type Together } from "./together";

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

// WCW-251: a link is known by what its sender put in it, not only by the day and the name.
describe("two links made on one day", () => {
  const H = 3_600_000;
  const free = (...on: number[]) => emptyWeek().map((_, i) => on.includes(i));
  const make = (...on: number[]): Together => ({ v: 1, week: "2026-12-26", people: [{ name: "Ana", free: free(...on) }] });
  const answered = (t: Together, name: string) => withPerson(t, { name, free: free(6) });
  const code = encodeTogether;
  const forSam = make(6, 14), forRobin = make(10);

  it("are two: an answer to the first says nothing about the second", () => {
    let list = rememberSent([], forSam, code(forSam), T0);
    const sams = answered(forSam, "Sam");
    list = markAnswered(list, sams, code(sams), T0 + 2 * H);
    list = rememberSent(list, forRobin, code(forRobin), T0 + 5 * H);
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({ code: code(forRobin), at: T0 + 5 * H });
    expect(list[0].answeredAt).toBeUndefined();
    expect(list[1]).toMatchObject({ code: code(sams), at: T0, answeredAt: T0 + 2 * H });
    // Robin's answer finds Robin's.
    const robins = answered(forRobin, "Robin");
    list = markAnswered(list, robins, code(robins), T0 + 6 * H);
    expect(list.map((s) => s.code)).toEqual([code(robins), code(sams)]);
    expect(forget(list, list[0].key).map((s) => s.code)).toEqual([code(sams)]);
  });

  it("also with the same times and another idea", () => {
    const yes = (t: Together, idea: string) => { const x = withIdeas(t, [idea]); return { ...x, people: x.people.map((p) => ({ ...p, votes: [true] })) }; };
    const dinner = yes(forSam, "Dinner"), walk = yes(forSam, "A walk");
    const list = rememberSent(rememberSent([], dinner, code(dinner), T0), walk, code(walk), T0 + H);
    expect(list).toHaveLength(2);
    // An idea that came with the answer doesn't make it another link.
    const back = answered(withIdeas(dinner, ["Cinema"]), "Sam");
    expect(markAnswered(list, back, code(back), T0 + 2 * H).map((s) => !!s.answeredAt)).toEqual([false, true]);
  });

  it("a corrected link takes the place of its own old one, once it is sent", () => {
    const right = make(6, 18);
    let list = sameLink(rememberSent([], forSam, code(forSam), T0), forSam, right);
    // Not sent yet: the old one is still what they have.
    expect(list).toHaveLength(1);
    expect(list[0].code).toBe(code(forSam));
    list = rememberSent(rememberSent(list, forRobin, code(forRobin), T0 + H), right, code(right), T0 + 5 * H);
    expect(list.map((s) => [s.code, s.at])).toEqual([[code(right), T0 + 5 * H], [code(forRobin), T0 + H]]);
    // Sam had answered the first version meanwhile: that is an answer to this link.
    const late = answered(forSam, "Sam");
    expect(markAnswered(list, late, code(late), T0 + 6 * H)[0]).toMatchObject({ code: code(late), answeredAt: T0 + 6 * H });
    // The same after it was stored, corrected twice and only copied.
    const again = make(7);
    list = rememberSent(sameLink(sameLink(readSent(JSON.stringify(list)), right, make(8)), make(8), again), again, code(again), T0 + 9 * H, "copied");
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({ code: code(again), at: T0 + 9 * H, copied: true });
    expect(entryOf(list, forSam)?.code).toBe(code(again));
  });

  it("the sender's times changed in the answered link: the entry opens the changed one", () => {
    const back = answered(forSam, "Sam");
    const changed = withPerson(back, { name: "Ana", free: free(6, 9) });
    let list = markAnswered(rememberSent([], forSam, code(forSam), T0), back, code(back), T0 + H);
    list = markAnswered(sameLink(list, back, changed), changed, code(changed), T0 + 2 * H);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ code: code(changed), at: T0, answeredAt: T0 + H });
  });

  it("what the live version stored still works: its answer, a resend, and a second link beside it", () => {
    const live = JSON.stringify([{ code: code(forSam), key: "2026-12-26|week|ana", at: T0, until: "2027-01-01" }]);
    const back = answered(forSam, "Sam");
    expect(markAnswered(readSent(live), back, code(back), T0 + H)).toMatchObject([{ code: code(back), at: T0, answeredAt: T0 + H }]);
    expect(rememberSent(readSent(live), forSam, code(forSam), T0 + H)).toMatchObject([{ code: code(forSam), at: T0 }]);
    expect(rememberSent(readSent(live), forRobin, code(forRobin), T0 + H)).toHaveLength(2);
    // It kept only the newest link of a day, so an answer to an earlier one still ends that wait.
    const earlier = answered(make(1), "Sam");
    expect(markAnswered(readSent(live), earlier, code(earlier), T0 + H)[0].answeredAt).toBe(T0 + H);
    // But never one this version stored by itself.
    expect(markAnswered(rememberSent([], forSam, code(forSam), T0), earlier, code(earlier), T0 + H)[0].answeredAt).toBeUndefined();
  });
});
