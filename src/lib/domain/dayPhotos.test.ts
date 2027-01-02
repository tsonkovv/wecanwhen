import { describe, expect, it } from "vitest";
import { cleanCaption, daysLeft, fitSize, hasPosted, heartLine, memoryRoll, photoPath, photosOn, toggleHeart, weekAgo, type DayPhoto } from "./dayPhotos";

const DAY = 86_400_000;
const now = Date.UTC(2026, 11, 15, 12);
const p = (o: Partial<DayPhoto>): DayPhoto => ({
  id: "p", spaceId: "s", memberId: "m", day: "2026-12-15", createdAt: now, expiresAt: now + 30 * DAY, hearts: [], mine: false, ...o,
});

describe("photo of the day", () => {
  it("fits big photos inside 1280 px and never enlarges", () => {
    expect(fitSize(4032, 3024)).toEqual({ width: 1280, height: 960 });
    expect(fitSize(3024, 4032)).toEqual({ width: 960, height: 1280 });
    expect(fitSize(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitSize(0, 600)).toEqual({ width: 0, height: 0 });
  });
  it("names files by space and photo", () => {
    expect(photoPath({ spaceId: "a", id: "b" })).toBe("a/b.jpg");
  });
  it("cleans captions to one short line", () => {
    expect(cleanCaption("  Window\n cat  ")).toBe("Window cat");
    expect(cleanCaption("   ")).toBeUndefined();
    expect(cleanCaption("x".repeat(100))).toHaveLength(80);
  });
  it("knows who already posted today, per space", () => {
    const list = [p({ memberId: "m1", spaceId: "s1" })];
    expect(hasPosted(list, "s1", "m1", "2026-12-15")).toBe(true);
    expect(hasPosted(list, "s2", "m1", "2026-12-15")).toBe(false);
    expect(hasPosted(list, "s1", "m1", "2026-12-16")).toBe(false);
  });
  it("shows today's live photos oldest first", () => {
    const list = [p({ id: "b", createdAt: now + 1 }), p({ id: "a" }), p({ id: "old", expiresAt: now - 1 }), p({ id: "y", day: "2026-12-14" })];
    expect(photosOn(list, "2026-12-15", now).map((x) => x.id)).toEqual(["a", "b"]);
  });
  it("rolls earlier days newest first and drops expired ones", () => {
    const list = [p({ id: "t" }), p({ id: "d1", day: "2026-12-14" }), p({ id: "d3", day: "2026-12-12" }), p({ id: "x", day: "2026-11-01", expiresAt: now - 1 })];
    expect(memoryRoll(list, "2026-12-15", now).map((d) => d.day)).toEqual(["2026-12-14", "2026-12-12"]);
  });
  it("counts days left", () => {
    expect(daysLeft(p({ expiresAt: now + 30 * DAY }), now)).toBe(29);
    expect(daysLeft(p({ expiresAt: now + 1000 }), now)).toBe(0);
  });
  it("toggles a heart", () => {
    const on = toggleHeart(p({}), "m2");
    expect(on.hearts).toEqual(["m2"]);
    expect(toggleHeart(on, "m2").hearts).toEqual([]);
  });
  it("writes who hearted it", () => {
    expect(heartLine([])).toBe("");
    expect(heartLine(["Mia"])).toBe("Mia");
    expect(heartLine(["Mia", "Sam"])).toBe("Mia and Sam");
    expect(heartLine(["Mia", "Sam", "Lu"])).toBe("Mia, Sam and Lu");
    expect(heartLine(["Mia", "Sam", "Lu", "Jo"])).toBe("Mia, Sam and 2 others");
  });

  it("brings back the same weekday a week ago, without hidden photos (WCW-161)", () => {
    const photos = [p({ id: "a", day: "2026-12-08" }), p({ id: "b", day: "2026-12-08", hidden: true }), p({ id: "c", day: "2026-12-09" })];
    expect(weekAgo(photos, "2026-12-15", now)?.photos.map((x) => x.id)).toEqual(["a"]);
    expect(weekAgo(photos, "2026-12-14", now)).toBeNull();
    expect(weekAgo([p({ id: "x", day: "2026-11-30" })], "2026-12-07", now)?.day).toBe("2026-11-30");
  });
});
