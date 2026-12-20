"use client";
/**
 * Which homepage arm (demo or control, WCW-195) sent this visitor to /t, for counting a link
 * made there. In memory only: the landing's links reach /t without a page load, so the value
 * survives; a link opened in a new tab carries it as ?ab= instead. Never stored, never sent
 * with anything but the counter's step name.
 */
import { isArm, type DemoArm } from "./domain/landingDemo";

let current: DemoArm | null = null;

export function setLandingArm(arm: DemoArm | null): void {
  current = arm;
}

/** The arm from ?ab= on this page, else the one the landing set in this tab. */
export function landingArm(): DemoArm | null {
  if (typeof window === "undefined") return null;
  const q = new URLSearchParams(window.location.search).get("ab");
  return isArm(q) ? q : current;
}
