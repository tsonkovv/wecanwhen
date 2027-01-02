import { expect, it } from "vitest";
import { otherText } from "./dropText";

it("the day of the time offered instead stays on one line (Czech “ne” alone at a line’s end reads as “no”)", () => {
  const start = +new Date(2027, 0, 10, 16);
  const said = otherText({ members: [{ id: "me" }, { id: "p" }] as never }, { kind: "confirmed", start, end: start + 7_200_000 } as never);
  expect(said).toMatch(/^Both free: [^ ]*\u00a010\u00a0?[^ ]* \d/); // "Sun 10 Jan 16:00", "Sun, Jan 10 4:00 PM"
});
