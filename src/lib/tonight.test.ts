import { describe, expect, it } from "vitest";
import { atLocal, todayISO, addDays } from "./dates";
import { emptyState, ME, type State } from "./store";
import { eveningOf, tonight } from "./tonight";

const day = todayISO();
function state(): State {
  const s = emptyState();
  s.spaces.push({ id: "c", name: "Home", kind: "couple", createdAt: 1, owner: ME, members: [{ id: ME, name: "Me" }, { id: "a", name: "Ana" }] });
  s.spaces.push({ id: "f", name: "Crew", kind: "friends", createdAt: 2, owner: ME, members: [{ id: ME, name: "Me" }, { id: "a2", name: "Ana" }, { id: "b", name: "Ben" }, { id: "k", name: "Kai" }] });
  return s;
}

describe("who's free tonight", () => {
  it("rolls to tomorrow evening late at night", () => {
    expect(eveningOf(atLocal(day, "12:00")).tomorrow).toBe(false);
    const late = eveningOf(atLocal(day, "22:30"));
    expect(late.tomorrow).toBe(true);
    expect(late.day).toBe(addDays(day, 1));
  });
  it("counts marked evenings only, busy wins, each person once", () => {
    const s = state();
    const at = (h: string) => atLocal(day, h);
    s.availability.push({ id: "1", spaceId: "c", memberId: "a", start: at("17:00"), end: at("23:30"), status: "free" });
    s.availability.push({ id: "2", spaceId: "f", memberId: "b", start: at("18:00"), end: at("23:00"), status: "free" });
    s.availability.push({ id: "3", spaceId: "f", memberId: "b", start: at("20:00"), end: at("21:00"), status: "busy" });
    const t = tonight(s, at("12:00"));
    expect(t.people.map((p) => [p.name, p.status])).toEqual([["Ana", "free"], ["Kai", "unknown"], ["Ben", "busy"]]);
    expect(t.spaceId).toBe("c");
  });
  it("is empty without a shared space", () => {
    expect(tonight(emptyState()).people).toEqual([]);
  });
});
