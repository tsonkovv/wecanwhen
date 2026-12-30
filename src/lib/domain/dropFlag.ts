/**
 * Drop it in and the one-tap answers that go with it (Wave 1, slice 1, WCW-259). Hidden unless the build is made with
 * NEXT_PUBLIC_DROP_IT_IN=beta, so merging it changes nothing for anybody. Rollback: build without it. Pure.
 */
export const dropItInOn = (flag: string | undefined = process.env.NEXT_PUBLIC_DROP_IT_IN): boolean => (flag ?? "").trim().toLowerCase() === "beta";
export const DROP_IT_IN = dropItInOn();
