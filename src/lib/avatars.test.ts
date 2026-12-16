import { describe, expect, it } from "vitest";
import { AVATARS, AVATAR_IDS, avatarSrc, avatarSvg, cleanAvatar, mirror } from "./avatars";

describe("drawn profile pictures (WCW-107)", () => {
  it("has ten characters, one per stored key, in picker order", () => {
    expect(AVATARS.map((a) => a.id)).toEqual([...AVATAR_IDS]);
    expect(new Set(AVATARS.map((a) => a.backdrop)).size).toBe(10);
  });

  it("keys fit the database check (lower-case letters, 1-16)", () => {
    for (const id of AVATAR_IDS) expect(id).toMatch(/^[a-z]{1,16}$/);
  });

  it("keeps only keys it knows", () => {
    expect(cleanAvatar("fox")).toBe("fox");
    for (const junk of ["", "Fox", "dragon", "<svg>", 3, null, undefined]) expect(cleanAvatar(junk)).toBeUndefined();
    expect(avatarSrc("dragon")).toBeUndefined();
    expect(avatarSrc(undefined)).toBeUndefined();
  });

  it("stays small: every portrait well under 6 KB of SVG", () => {
    for (const id of AVATAR_IDS) {
      const svg = avatarSvg(id);
      expect(svg.startsWith("<svg")).toBe(true);
      expect(svg).not.toMatch(/NaN|undefined/);
      expect(svg.length).toBeLessThan(6000);
    }
  });

  it("mirrors a path across the middle", () => {
    expect(mirror("M10 20L30 40C1 2 3 4 5 6H10V7Z")).toBe("M90 20L70 40C99 2 97 4 95 6H90V7Z");
    expect(mirror("M20 50A5 5 0 1 0 30 50")).toBe("M80 50A5 5 0 1 1 70 50");
  });

  it("makes a data URL the app's CSP allows (img-src data:)", () => {
    expect(avatarSrc("owl")).toMatch(/^data:image\/svg\+xml,%3Csvg/);
    expect(avatarSrc("owl")).toBe(avatarSrc("owl"));
  });
});
