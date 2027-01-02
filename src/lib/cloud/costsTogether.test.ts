import { describe, expect, it } from "vitest";
import { costArgs, expenseArgs, rowsToLocal, type CloudRows } from "./mapping";

// WCW-217: a treat, its plan and the thanks survive the trip to the database and back.
const rows = (extra: object, thanks: CloudRows["thanks"]): CloudRows => ({
  profile: null,
  spaces: [{ id: "h", name: "Home", kind: "couple", owner_id: "u1", created_at: "2026-12-01T00:00:00Z" }],
  members: [{ id: "m1", space_id: "h", user_id: "u1", display_name: "Alex", role: "owner" }, { id: "m2", space_id: "h", user_id: "u2", display_name: "Robin", role: "member" }],
  events: [], availability: [], tasks: [], shopping: [], notes: [], polls: [], pollOptions: [], pollVotes: [], settlements: [],
  expenses: [{ id: "c", space_id: "h", title: "Dinner", paid_by: "m2", currency: "CZK", total_minor: 64000, spent_on: "2026-12-20", ...extra }],
  shares: [{ space_id: "h", expense_id: "c", member_id: "m2", amount_minor: 64000 }],
  thanks,
} as unknown as CloudRows);

describe("costs together in the cloud", () => {
  it("reads treat, plan and thanks; my own thanks come back as me", () => {
    const { data, me } = rowsToLocal(rows({ treat: true, event_id: "e1" }, [{ space_id: "h", expense_id: "c", member_id: "m1" }]), "u1");
    expect(data.expenses[0]).toMatchObject({ treat: true, eventId: "e1", thanks: ["me"], paidBy: "m2" });
    expect(costArgs(data.expenses[0], me)).toMatchObject({ p_paid_by: "m2", p_treat: true, p_event: "e1" });
  });
  it("a database without the new columns reads exactly as before", () => {
    const { data, me } = rowsToLocal(rows({}, null), "u1");
    expect(Object.keys(data.expenses[0]).sort()).toEqual(["currency", "date", "id", "paidBy", "shares", "spaceId", "title", "totalMinor"]);
    expect(expenseArgs(data.expenses[0], me)).not.toHaveProperty("p_treat");
  });
});
