import { describe, expect, it } from "vitest";
import { emptyState, type State } from "./store";
import { spaceExport, spaceExportFileName } from "./spaceExport";

// Fictional data only.
const state = (): State => ({
  ...emptyState(),
  spaces: [
    { id: "s1", name: "Weekend Crew", kind: "friends", members: [{ id: "me", name: "Ana" }, { id: "m2", name: "Bo", account: true }], createdAt: Date.UTC(2026, 11, 1), owner: "me" },
    { id: "s2", name: "Other", kind: "couple", members: [{ id: "me", name: "Ana" }], createdAt: 0, owner: "me" },
  ] as State["spaces"],
  events: [
    { id: "e1", spaceId: "s1", title: "Picnic", start: 1, end: 2, allDay: false },
    { id: "e2", spaceId: "s2", title: "Secret", start: 1, end: 2, allDay: false },
  ],
  tasks: [{ id: "t1", spaceId: "s2", title: "Elsewhere" } as State["tasks"][number]],
  cloud: { userId: "acct-1", me: { s1: "me" } },
});

describe("space export", () => {
  it("holds only the chosen space, without account ids", () => {
    const out = spaceExport(state(), "s1", new Date("2026-12-21T10:00:00Z"))!;
    expect(out.format).toBe("wecanwhen-space");
    expect(out.space.name).toBe("Weekend Crew");
    expect(out.space.members).toEqual([{ id: "me", name: "Ana", joinedWithAccount: false }, { id: "m2", name: "Bo", joinedWithAccount: true }]);
    expect(out.plans.map((e) => e.id)).toEqual(["e1"]);
    expect(out.tasks).toEqual([]);
    const text = JSON.stringify(out);
    expect(text).not.toContain("Secret");
    expect(text).not.toContain("acct-1");
  });
  it("is null for a space this device doesn't have", () => {
    expect(spaceExport(state(), "nope")).toBeNull();
  });
  it("makes a safe file name", () => {
    expect(spaceExportFileName("Výlet: Šumava & co.", new Date("2026-12-21T10:00:00Z"))).toBe("wecanwhen-space-vylet-sumava-co-2026-12-21.json");
    expect(spaceExportFileName("Дім", new Date("2026-12-21T10:00:00Z"))).toBe("wecanwhen-space-space-2026-12-21.json");
  });
});
