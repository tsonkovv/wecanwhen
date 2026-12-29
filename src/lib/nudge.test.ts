import { describe, expect, it } from "vitest";
import { pollAdded } from "./nudge";
import { ME, type Space } from "./store";

const space = (o: Partial<Space>, ...others: [string, boolean][]): Space => ({ id: "c", name: "Couple", kind: "couple", createdAt: 1, owner: ME, members: [{ id: ME, name: "Alex" }, ...others.map(([name, account]) => ({ id: name, name, ...(account ? { account } : {}) }))], ...o });

describe("a new poll says who can vote (WCW-252)", () => {
  it("everyone, once everyone has joined; else whom to invite", () => {
    expect(pollAdded(space({}, ["Tomas", true]), true)).toBe("Poll added. Everyone can vote now.");
    expect(pollAdded(space({}, ["Tomas", false]), true)).toBe("Poll added. Invite Tomas to vote.");
    expect(pollAdded(space({}, ["Tomas", true], ["Eva", false]), true)).toBe("Poll added. Invite Eva to vote.");
    expect(pollAdded(space({}, ["Tomas", false], ["Eva", false]), true)).toBe("Poll added. Invite the others to vote.");
    expect(pollAdded(space({}), true)).toBe("Poll added. Invite the others to vote.");
    expect(pollAdded(space({}, ["Former member", false]), true)).toBe("Poll added. Invite the others to vote."); // their account is gone, so nobody else is there (WCW-256)
  });
  it("without accounts a name is all there can be, and a space of one's own has nobody to ask", () => {
    expect(pollAdded(space({}, ["Tomas", false]), false)).toBe("Poll added. Everyone can vote now.");
    expect(pollAdded(space({ kind: "personal" }), true)).toBe("Poll added");
  });
});
