/** A person's own colour (WCW-220): you wear the accent, everyone else one of the brand pastels. */
export type FaceHue = "you" | "orange" | "blue" | "green" | "pink" | "yellow";
const OTHERS: readonly FaceHue[] = ["orange", "blue", "green", "pink", "yellow"];

/** The colour of the nth person in a list that starts with you. */
export const faceAt = (n: number): FaceHue => (n === 0 ? "you" : OTHERS[(n - 1) % OTHERS.length]);

/**
 * Given out in the order people appear in your spaces, so two people you see side by side
 * differ (a colour worked out from a name would clash one time in five), and the same person
 * has the same colour on every screen. Never the only sign of who it is: initials always show.
 */
export function faceHue(spaces: readonly { members: readonly { id: string }[] }[], me: string, id: string): FaceHue {
  if (id === me) return "you";
  const people = [...new Set(spaces.flatMap((x) => x.members.map((m) => m.id)))].filter((x) => x !== me);
  const at = people.indexOf(id);
  return faceAt((at < 0 ? people.length : at) + 1);
}
