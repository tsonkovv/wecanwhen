/** Each kind of space has one brand pastel, used for its badge, tokens and cards. */
export type Hue = "green" | "orange" | "blue" | "purple";
export function hueFor(kind: string | undefined): Hue {
  return kind === "friends" ? "orange" : kind === "travel" ? "blue" : kind === "personal" ? "purple" : "green";
}
