/**
 * The picture of a week to share (Wave 1, slice 4, WCW-262). On in every release since 0.10.0 (.github/workflows/release.yml).
 * Hidden unless the build is made with NEXT_PUBLIC_WEEK_PICTURE=beta; without it no door to it is shown and the Sunday minute stays as it was. Rollback: build without it. Pure.
 */
export const weekPictureOn = (flag: string | undefined = process.env.NEXT_PUBLIC_WEEK_PICTURE): boolean => (flag ?? "").trim().toLowerCase() === "beta";
export const WEEK_PICTURE = weekPictureOn();
