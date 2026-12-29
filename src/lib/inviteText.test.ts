import { describe, expect, it } from "vitest";
import { invitationWords, inviteMessage } from "./inviteText";

describe("invite wording (WCW-102), English", () => {
  it("writes the share message from what it knows", () => {
    expect(inviteMessage({ who: "Jamie", space: "Home", by: "Emma" })).toBe("Jamie, Emma invited you to “Home” on WeCanWhen.");
    expect(inviteMessage({ space: "Home", by: "Emma" })).toBe("Emma invited you to “Home” on WeCanWhen.");
    expect(inviteMessage({ who: "Jamie", space: "Home" })).toBe("Jamie, join “Home” on WeCanWhen.");
    expect(inviteMessage({})).toBe("Join our shared space on WeCanWhen.");
  });

  it("says the same on the invitation and on the join page (WCW-257)", () => {
    expect(invitationWords({ space: "Home", by: "Emma", to: "Jamie" })).toEqual({ from: "Emma", title: "Join “Home”", to: "For Jamie", note: "WeCanWhen keeps free times, plans, lists and costs in one place." });
    expect(invitationWords({ space: " ", by: "", to: "" })).toEqual({ from: "WeCanWhen", title: "Join a shared space", to: undefined, note: "WeCanWhen keeps free times, plans, lists and costs in one place." });
  });
});
