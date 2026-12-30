/**
 * Today together and the Together Score (Wave 1, slice 3, WCW-261): one card for what is shared today, one answer about a plan
 * for everybody, one number for the week. Hidden unless the build is made with NEXT_PUBLIC_TOGETHER_SCORE=beta; without it
 * Today, the weeks in a row and "Did it happen?" stay as they were. Rollback: build without it. Pure.
 */
export const scoreOn = (flag: string | undefined = process.env.NEXT_PUBLIC_TOGETHER_SCORE): boolean => (flag ?? "").trim().toLowerCase() === "beta";
export const TOGETHER_SCORE = scoreOn();
