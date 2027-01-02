import type { SpaceKind } from "./entitlements";

/**
 * Your circle (WCW-223): who stands around you on your profile. Every shared space is a half ring
 * over your picture, the closest people on the closest ring, so the drawing is a map of your spaces
 * and not a decoration. Pure; drawn in components/app/ProfileCircle.tsx.
 */
export interface CircleSpace { id: string; kind: SpaceKind; members: readonly { id: string }[] }
export interface Ring {
  /** The space. */
  id: string;
  kind: SpaceKind;
  /** Who is drawn on it, in the space's own order. */
  people: string[];
  /** How many more are in it without a seat. */
  more: number;
}

export const MAX_RINGS = 3;
/** Seats per ring: the further out, the more room. */
const SEATS = [3, 5, 6];
const CLOSEST: readonly SpaceKind[] = ["couple", "household", "family", "friends", "travel"];

/** A person stands on one ring only, the closest they share with you. */
export function circleOf(spaces: readonly CircleSpace[], me: string): { rings: Ring[]; /** nobody has joined you yet */ isAlone: boolean } {
  const near = (k: SpaceKind) => { const at = CLOSEST.indexOf(k); return at < 0 ? CLOSEST.length : at; };
  const closest = (a: CircleSpace, b: CircleSpace) => near(a.kind) - near(b.kind);
  const company = (x: CircleSpace) => Number(x.members.some((m) => m.id !== me));
  // With more spaces than rings, the ones with people in them get the rings.
  const shared = spaces.filter((x) => x.kind !== "personal").sort((a, b) => company(b) - company(a) || closest(a, b)).slice(0, MAX_RINGS).sort(closest);
  const placed = new Set([me]);
  const rings = shared.map((x, i) => {
    const people = x.members.map((m) => m.id).filter((id) => !placed.has(id) && placed.add(id));
    const room = people.length > SEATS[i] ? SEATS[i] - 1 : people.length; // the last seat becomes "+3"
    return { id: x.id, kind: x.kind, people: people.slice(0, room), more: people.length - room };
  });
  return { rings, isAlone: placed.size === 1 };
}

/** How far each ring is turned, in degrees, so one person per ring doesn't stand in a queue. */
const TURN = [16, -22, 10];
/** The part of the half circle that has seats: its ends sink away beside your picture. */
const SPAN = 156;

/** Where `n` seats go on ring `ring`: points on the unit half circle, left to right, y up. */
export function seats(n: number, ring: number): { x: number; y: number }[] {
  const turn = TURN[ring % TURN.length] / Math.max(1, n - 0.5);
  return Array.from({ length: n }, (_, i) => {
    const a = ((90 + SPAN / 2 - (SPAN * (i + 0.5)) / n + turn) * Math.PI) / 180;
    return { x: Math.cos(a), y: Math.sin(a) };
  });
}
