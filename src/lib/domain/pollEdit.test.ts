import { describe, expect, it } from "vitest";
import { applyPollEdit, votesClearedBy, votesHidden, type EditablePoll } from "./pollEdit";

const poll = (): EditablePoll => ({
  question: "Where should we eat?",
  options: [
    { id: "a", label: "Pizza", votes: ["me", "m2"] },
    { id: "b", label: "Ramen", votes: ["m3"] },
    { id: "c", label: "Tacos", votes: [] },
  ],
});
let n = 0;
const next = () => `new${++n}`;

describe("applyPollEdit", () => {
  it("keeps unchanged options with their votes", () => {
    const { poll: p, cleared } = applyPollEdit(poll(), " Where to eat? ", [{ from: "a", label: "Pizza" }, { from: "b", label: " Ramen " }, { from: "c", label: "Tacos" }], undefined, next);
    expect(p.question).toBe("Where to eat?");
    expect(p.options.map((o) => [o.id, o.votes.length])).toEqual([["a", 2], ["b", 1], ["c", 0]]);
    expect(cleared).toBe(0);
  });
  it("a reworded option starts over: new id, no votes", () => {
    const { poll: p, cleared } = applyPollEdit(poll(), "Q", [{ from: "a", label: "Pasta" }, { from: "b", label: "Ramen" }], "2026-12-20", next);
    expect(p.options[0].id).not.toBe("a");
    expect(p.options[0].votes).toEqual([]);
    expect(p.options[1].id).toBe("b");
    expect(p.deadline).toBe("2026-12-20");
    expect(cleared).toBe(2); // Pizza's two votes; Tacos (removed) had none
  });
  it("removed options take their votes; blank rows are dropped; new rows are added", () => {
    const { poll: p, cleared } = applyPollEdit(poll(), "Q", [{ from: "a", label: "Pizza" }, { label: "" }, { label: "Sushi" }], undefined, next);
    expect(p.options.map((o) => o.label)).toEqual(["Pizza", "Sushi"]);
    expect(cleared).toBe(1);
  });
  it("votesClearedBy previews the loss", () => {
    expect(votesClearedBy(poll(), [{ from: "a", label: "Pizza" }, { from: "b", label: "Udon" }, { from: "c", label: "Tacos" }])).toBe(1);
  });
});

describe("votesHidden", () => {
  const hidden = { ...poll(), hidden: true };
  it("hides others' votes until I vote", () => {
    expect(votesHidden({ ...hidden, options: hidden.options.map((o) => ({ ...o, votes: o.votes.filter((v) => v !== "me") })) }, "me", "2026-12-15")).toBe(true);
    expect(votesHidden(hidden, "me", "2026-12-15")).toBe(false);
  });
  it("shows everything on open polls, decided polls and once voting closed", () => {
    const notMine = (p: EditablePoll) => ({ ...p, options: p.options.map((o) => ({ ...o, votes: [] })) });
    expect(votesHidden(notMine(poll()), "me", "2026-12-15")).toBe(false);
    expect(votesHidden(notMine({ ...hidden, confirmedOptionId: "a" }), "me", "2026-12-15")).toBe(false);
    expect(votesHidden(notMine({ ...hidden, deadline: "2026-12-14" }), "me", "2026-12-15")).toBe(false);
    expect(votesHidden(notMine({ ...hidden, deadline: "2026-12-15" }), "me", "2026-12-15")).toBe(true);
  });
});
