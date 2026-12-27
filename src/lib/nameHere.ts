"use client";
import { getState } from "./store";

/** The name this phone knows its owner by: the app's, else the one given on a free-time link or a vote. Asked for once (WCW-252). */
export function nameHere(): string {
  try {
    return getState().profile.name || (localStorage.getItem("wcw-together-name") ?? "");
  } catch {
    return "";
  }
}
