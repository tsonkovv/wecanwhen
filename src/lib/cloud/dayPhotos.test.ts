import { describe, expect, it } from "vitest";
import { emptyState, type State } from "../store";
import { photoMessage, toPhotos } from "./dayPhotos";

const row = (o: Record<string, unknown> = {}) => ({
  id: "p1", space_id: "s1", member_id: "m1", posted_by: "u1", day: "2026-12-15", caption: null, width: 1280, height: 960,
  created_at: "2026-12-15T08:00:00Z", expires_at: "2027-01-14T08:00:00Z", hidden_at: null, ...o,
});

describe("photo of the day, network side", () => {
  it("turns rows and hearts into photos and marks my own", () => {
    const [p] = toPhotos([row()], [{ photo_id: "p1", member_id: "m2" }, { photo_id: "x", member_id: "m3" }], "u1");
    expect(p).toMatchObject({ id: "p1", spaceId: "s1", memberId: "m1", day: "2026-12-15", hearts: ["m2"], mine: true, hidden: false, width: 1280 });
    expect(p.caption).toBeUndefined();
    expect(toPhotos([row({ hidden_at: "2026-12-15T09:00:00Z" })], [], "u2")[0]).toMatchObject({ mine: false, hidden: true });
  });
  it("explains refusals in plain words", () => {
    expect(photoMessage({ code: "23505", message: "duplicate key value" })).toMatch(/already shared today/);
    expect(photoMessage({ code: "P0001", message: "Photos are paused for today. Try again tomorrow." })).toBe("Photos are paused for today. Try again tomorrow.");
    expect(photoMessage({ message: "new row violates row-level security policy" })).toMatch(/can’t do that/);
    expect(photoMessage({ message: "Failed to fetch" })).toMatch(/offline/);
    expect(photoMessage(null)).toMatch(/Something went wrong/);
  });
  it("only offers photos in synced shared spaces", async () => {
    const { eligibleSpaces, photoSpaces } = await import("./dayPhotos");
    const s: State = {
      ...emptyState(),
      spaces: [
        { id: "p", name: "Me", kind: "personal", owner: "me", createdAt: 0, members: [] },
        { id: "a", name: "Flat", kind: "friends", owner: "me", createdAt: 0, members: [] },
        { id: "b", name: "Local", kind: "couple", owner: "me", createdAt: 0, members: [] },
      ],
      cloud: { userId: "u1", me: { p: "mp", a: "ma" } },
    };
    // Cloud is switched off in unit tests (no NEXT_PUBLIC_SUPABASE_*), so nothing is offered.
    expect(photoSpaces(s)).toEqual([]);
    expect(eligibleSpaces(s).map((x) => x.id)).toEqual(["a"]);
    expect(eligibleSpaces({ ...s, cloud: undefined })).toEqual([]);
  });
});
