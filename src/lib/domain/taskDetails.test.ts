// WCW-058: detailed to-dos. Malformed details are dropped, never crash a list.
import { describe, expect, it } from "vitest";
import { clean, isNewFor, lengthLabel } from "./taskDetails";

describe("clean", () => {
  it("keeps well-formed details", () => {
    expect(clean({ due: "2027-05-12", kind: "vet", time: "14:30", mins: 45, place: " Clinic ", note: "Card", private: true, by: "me" }))
      .toEqual({ kind: "vet", time: "14:30", mins: 45, place: "Clinic", note: "Card", private: true, by: "me" });
  });
  it("drops what a newer or damaged copy may hold", () => {
    expect(clean({ due: "2027-05-12", kind: "spa", time: "25:00", mins: 3, place: "   ", note: 5, private: "yes" })).toEqual({});
  });
  it("a time needs a day, a length needs a time", () => {
    expect(clean({ time: "10:00", mins: 30 })).toEqual({});
    expect(clean({ due: "2027-05-12", mins: 30 })).toEqual({});
  });
  it("caps place and note", () => {
    const d = clean({ place: "x".repeat(500), note: "y".repeat(5000) });
    expect(d.place).toHaveLength(120);
    expect(d.note).toHaveLength(1000);
  });
});

describe("isNewFor", () => {
  const t = { assignee: "me", done: false, createdAt: 2000, by: "m2" };
  it("marks a to-do someone else gave me after I last looked", () => expect(isNewFor(t, "me", 1000)).toBe(true));
  it("not once I have looked", () => expect(isNewFor(t, "me", 3000)).toBe(false));
  it("never my own, someone else's, unknown author or done", () => {
    expect(isNewFor({ ...t, by: "me" }, "me", 0)).toBe(false);
    expect(isNewFor({ ...t, assignee: "m2" }, "me", 0)).toBe(false);
    expect(isNewFor({ ...t, by: undefined }, "me", 0)).toBe(false);
    expect(isNewFor({ ...t, done: true }, "me", 0)).toBe(false);
  });
});

it("labels lengths", () => {
  expect([lengthLabel(30), lengthLabel(60), lengthLabel(90)]).toEqual(["30 min", "1 h", "1 h 30 min"]);
});
