/**
 * Drop it in and the one-tap answers that go with it (Wave 1, slice 1, WCW-259). Hidden unless the build is made with
 * NEXT_PUBLIC_DROP_IT_IN=beta. Rollback: build without it. Złoty comes and goes with it. What stays for everybody either way
 * is in WCW-D162: the word "task" for a to-do, days read in more ways, and that a build without it can show what one with it made. Pure.
 */
export const dropItInOn = (flag: string | undefined = process.env.NEXT_PUBLIC_DROP_IT_IN): boolean => (flag ?? "").trim().toLowerCase() === "beta";
export const DROP_IT_IN = dropItInOn();
