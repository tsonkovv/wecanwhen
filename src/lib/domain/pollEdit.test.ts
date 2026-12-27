import { describe, expect, it } from "vitest";
import { applyPollEdit, sinceOpened, undoPollEdit, votesClearedBy, votesHidden, type EditablePoll } from "./pollEdit";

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

describe("a poll that others change at the same time (WCW-253)", () => {
  const o = (id: string, label = id, votes: string[] = []): EditablePoll["options"][number] => ({ id, label, votes });
  const at = (options: EditablePoll["options"], more: Partial<EditablePoll> = {}): EditablePoll => ({ question: "Where?", options, ...more });
  const drafts = (p: EditablePoll) => p.options.map((x) => ({ from: x.id, label: x.label }));
  const saved = (opened: EditablePoll, now: EditablePoll, question: string, d: { from?: string; label: string }[], deadline?: string) => {
    const e = sinceOpened(opened, now, question, d, deadline);
    const r = applyPollEdit(now, e.question, e.drafts, e.deadline, () => "new");
    return { question: r.poll.question, deadline: r.poll.deadline, options: r.poll.options.map((x) => `${x.label}(${x.votes.join()})`), cleared: r.cleared };
  };
  const opened = at([o("a", "Pizza", ["me"]), o("b", "Ramen", ["kid"])], { deadline: "2026-12-20" });

  it("an answer that came while the form was open stays, with its vote; one taken out meanwhile stays out", () => {
    const now = at([o("a", "Pizza", ["me"]), o("c", "Sushi", ["ann"])], { deadline: "2026-12-20" });
    expect(saved(opened, now, "Where to eat?", drafts(opened), "2026-12-20")).toEqual({ question: "Where to eat?", deadline: "2026-12-20", options: ["Pizza(me)", "Sushi(ann)"], cleared: 0 });
  });

  it("what the form didn't touch stays as somebody else made it", () => {
    const now = at([o("a", "Pizza", ["me"]), o("b", "Ramen", ["kid", "ann"])], { question: "Dinner where?", deadline: "2026-12-24" });
    expect(saved(opened, now, "Where?", [{ from: "a", label: "Pizza!" }, { from: "b", label: "Ramen" }], "2026-12-20")).toEqual({ question: "Dinner where?", deadline: "2026-12-24", options: ["Pizza!()", "Ramen(kid,ann)"], cleared: 1 });
    expect(saved(opened, now, "Where?", drafts(opened), undefined).deadline).toBeUndefined();
  });

  it("an answer reworded here and taken out there comes back in the new words", () => {
    expect(saved(opened, at([opened.options[0]]), "Where?", [{ from: "a", label: "Pizza" }, { from: "b", label: "Ramen bar" }], "2026-12-20").options).toEqual(["Pizza(me)", "Ramen bar()"]);
  });

  it("never leaves fewer than two answers: those the form shows stay", () => {
    const only = at([opened.options[0]]);
    expect(saved(opened, only, "Lunch?", drafts(opened)).options).toEqual(["Pizza(me)", "Ramen()"]);
    expect(saved(opened, at([opened.options[0], o("c", "Sushi", ["ann"])]), "Lunch?", drafts(opened)).options).toEqual(["Pizza(me)", "Sushi(ann)"]);
    // one with a day and an hour keeps them, or choosing it would make no plan
    const days = at([{ ...o("a", "Mon"), start: 1, end: 2 }, { ...o("b", "Tue"), start: 3, end: 4 }]), e = sinceOpened(days, at([days.options[0]]), "When?", drafts(days), undefined);
    expect(applyPollEdit(at([days.options[0]]), e.question, e.drafts, e.deadline, () => "new").poll.options).toEqual([days.options[0], { id: "new", label: "Tue", votes: [], start: 3, end: 4 }]);
    // emptied by hand: the form still asks for a second one
    expect(saved(opened, only, "Lunch?", [{ from: "a", label: "Pizza" }, { from: "b", label: "" }]).options).toEqual(["Pizza(me)"]);
  });

  it("Undo takes back only its own change: later answers and votes stay", () => {
    const before = at([o("a", "Pizza", ["me"]), o("b", "Ramen", ["kid"])], { deadline: "2026-12-20" });
    const after = at([o("b", "Ramen", ["kid"]), o("n", "Thai", ["me"])], { question: "Lunch?" });
    const now = at([o("b", "Ramen", ["ann"]), o("n", "Thai", ["me", "ann"]), o("s", "Sushi", ["ann"])], { question: "Lunch?" });
    expect(undoPollEdit(before, after, now)).toEqual(at([o("a", "Pizza", ["me"]), o("b", "Ramen", ["ann"]), o("s", "Sushi", ["ann"])], { deadline: "2026-12-20" }));
    expect(undoPollEdit(before, after, after)).toEqual(before);
    expect(undoPollEdit(before, after, { ...now, question: "Brunch?", deadline: "2026-12-30" })).toMatchObject({ question: "Brunch?", deadline: "2026-12-30" });
    // a vote given with an answer that was there already goes back, and one given meanwhile stays
    const voted = at([o("a", "Pizza", ["me"]), o("b", "Ramen", ["kid", "me"])]);
    expect(undoPollEdit(before, voted, at([o("a", "Pizza", ["me", "ann"]), o("b", "Ramen", ["kid", "me", "ann"])])).options.map((x) => x.votes)).toEqual([["me", "ann"], ["kid", "ann"]]);
  });
});
