import { describe, expect, it } from "vitest";
import { pictureName } from "./pictureName";
import { planAsks, planFaces, planWhen, shareText } from "./planCardText";
import { emptyState, type CalEvent, type Poll, type State } from "./store";

const start = new Date(2026, 11, 19, 19).getTime();
const plan = (o: Partial<CalEvent> = {}): CalEvent => ({ id: "e", spaceId: "s", title: "Dinner", start, end: start + 7_200_000, allDay: false, ...o });
const state = (polls: Poll[] = []): State => ({ ...emptyState(), polls, spaces: [{ id: "s", name: "Home", kind: "household", createdAt: 0, owner: "me", members: [{ id: "me", name: "Alex" }, { id: "mia", name: "Mia", account: true }, { id: "sam", name: "Sam" }] }] });

describe("who is on the card (WCW-256)", () => {
  it("only who said Going, never somebody who hasn't said anything", () => {
    expect(planFaces(state(), plan({ rsvp: { me: "going", mia: "maybe" } }))).toEqual({ ids: ["me"], answered: true });
    expect(planFaces(state(), plan({ rsvp: { mia: "no" } }))).toEqual({ ids: [], answered: true });
    expect(planFaces(state(), plan())).toEqual({ ids: [], answered: false });
  });
  it("made from a poll and not answered yet: who picked that time", () => {
    const poll: Poll = { id: "p", spaceId: "s", question: "When?", createdAt: 0, confirmedOptionId: "a", eventId: "e", options: [{ id: "a", label: "Sat", start, end: start + 7_200_000, votes: ["mia", "me"] }, { id: "b", label: "Sun", votes: ["sam"] }] };
    expect(planFaces(state([poll]), plan({ fromPollId: "p" }))).toEqual({ ids: ["mia", "me"], answered: false });
    expect(planFaces(state([poll]), plan({ fromPollId: "p", rsvp: { mia: "going" } }))).toEqual({ ids: ["mia"], answered: true });
    // At another time since: nobody picked that one.
    expect(planFaces(state([poll]), plan({ fromPollId: "p", start: start + 3_600_000, end: start + 10_800_000 }))).toEqual({ ids: [], answered: false });
  });
  it("asks as long as somebody it is for hasn't said, and it is still ahead", () => {
    const all = plan({ rsvp: { mia: "going", sam: "no" } });
    expect([planAsks(state(), plan({ rsvp: { me: "going" } }), start), planAsks(state(), all, start), planAsks(state(), plan(), start + 86_400_000)]).toEqual([true, false, false]);
    const s = state(); s.spaces[0].members[2].name = "Former member"; // nobody waits for an account that is gone
    expect(planAsks(s, plan({ rsvp: { mia: "going" } }), start)).toBe(false);
  });
});

describe("the line in the chat", () => {
  it("says what and when, and asks while somebody hasn't answered", () => {
    expect(planWhen(plan())).toMatch(/^Saturday, December 19, (19:00|7:00 PM)$/);
    expect(planWhen(plan({ allDay: true }))).toBe("Saturday, December 19");
    expect(shareText("Dinner at Noor’s", "Sat 19 Dec, 19:00", false)).toBe("It’s a plan: Dinner at Noor’s, Sat 19 Dec, 19:00. wecanwhen.app/?s=plan");
    expect(shareText("Dinner", "Sat 19 Dec, 19:00", true)).toBe("Dinner, Sat 19 Dec, 19:00. Are you coming? wecanwhen.app/?s=plan");
  });
});

describe("what a shared picture is called", () => {
  it("what is on it, in any language, without what a file system takes for something else", () => {
    expect(pictureName("Vevere, út 29. 12.")).toBe("Vevere, út 29. 12.png");
    expect(pictureName("Where should we eat?")).toBe("Where should we eat.png");
    expect(pictureName("../Kino 19:00 / Вечеря")).toBe("Kino 19 00 Вечеря.png");
    expect(pictureName("a\u202Egnp.exe\n")).toBe("a gnp.exe.png");
    expect(pictureName("👨‍👩‍👧 Zoo")).toBe("👨‍👩‍👧 Zoo.png");
    expect(pictureName(" ?? ")).toBe("WeCanWhen.png");
    expect([...pictureName("🎉".repeat(90))]).toHaveLength(64);
  });
});
