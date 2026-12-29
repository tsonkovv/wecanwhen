import { describe, expect, it } from "vitest";
import { invitationWords, inviteMessage } from "./inviteText";

describe("invite wording (WCW-102), English", () => {
  it("writes the message the way somebody would who sends it themselves", () => {
    expect(inviteMessage({ who: " Jamie ", space: "Home" })).toBe("Jamie, I’m inviting you to our space “Home” on WeCanWhen.");
    expect(inviteMessage({ space: "Home" })).toBe("I’m inviting you to our space “Home” on WeCanWhen.");
  });

  it("says the same on the invitation and on the join page (WCW-257)", () => {
    expect(invitationWords({ space: "Home", by: "Emma", to: "Jamie" })).toEqual({ from: "Emma", title: "Join “Home”", to: "For Jamie", note: "WeCanWhen is a shared planner: free time, plans, lists and costs in one place." });
    expect(invitationWords({ space: " ", by: "", to: "" })).toEqual({ from: undefined, title: "Join a shared space", to: undefined, note: "WeCanWhen is a shared planner: free time, plans, lists and costs in one place." });
  });
});
