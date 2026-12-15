import { describe, expect, it } from "vitest";
import { inviteMessage, joinGreeting } from "./inviteText";

describe("invite wording (WCW-102), English", () => {
  it("writes the share message from what it knows", () => {
    expect(inviteMessage({ who: "Jamie", space: "Home", by: "Emma" })).toBe("Jamie, Emma invited you to “Home” on WeCanWhen.");
    expect(inviteMessage({ space: "Home", by: "Emma" })).toBe("Emma invited you to “Home” on WeCanWhen.");
    expect(inviteMessage({ who: "Jamie", space: "Home" })).toBe("Jamie, join “Home” on WeCanWhen.");
    expect(inviteMessage({})).toBe("Join our shared space on WeCanWhen.");
  });

  it("greets on the join page by space and inviter", () => {
    expect(joinGreeting({ space: "Home", by: "Emma" })).toEqual({ title: "Join “Home”", subtitle: "Emma invited you to plan together on WeCanWhen." });
    expect(joinGreeting({ space: "", by: "" })).toEqual({ title: "Join a shared space", subtitle: "Someone invited you to plan together on WeCanWhen." });
  });
});
