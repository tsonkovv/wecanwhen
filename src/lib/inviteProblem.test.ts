import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { inviteProblem, isDeadLink } from "./inviteProblem";

describe("why a link doesn't work (WCW-257)", () => {
  it("knows the server's own words for a link that is over", () => {
    const sql = readdirSync("supabase/migrations").sort().map((f) => readFileSync(`supabase/migrations/${f}`, "utf8")).join("\n");
    for (const said of ["This invite link is invalid or has expired", "This invite link has already been used"]) {
      expect(sql).toContain(`'${said}'`);
      expect(isDeadLink(said)).toBe(true);
      expect(inviteProblem(said)).toBe("This link no longer works. Ask the person who invited you for a new link.");
    }
  });
  it("says the rest in words the app has, and leaves what it doesn't know", () => {
    expect(inviteProblem("This space is archived. Ask its admins to unarchive it first.")).toBe("This space is archived.");
    expect(inviteProblem("This space is full: it holds up to 4 people on Free. Pro makes room for 10.")).toBe("This space is full on Free.");
    expect(inviteProblem("Only space admins can invite")).toBe("Only space admins can invite");
    expect(isDeadLink("This space is archived")).toBe(false);
  });
});
