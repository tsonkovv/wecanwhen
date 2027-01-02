"use client";
import { useEffect } from "react";
import { playOnce } from "./playOnce";

/** Lets the drawings on a page play once each as they come into view (motion.css). Draws nothing itself. */
export function PlayOnce({ of }: { of: string }) {
  useEffect(() => {
    const stops = [...document.querySelectorAll<HTMLElement>(of)].map((el) => playOnce(el));
    return () => stops.forEach((stop) => stop());
  }, [of]);
  return null;
}
