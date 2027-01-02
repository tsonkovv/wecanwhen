"use client";
/**
 * One way to add anything, from anywhere: the + button (or any "Add" link) opens
 * a bottom sheet with six choices (Hick's law: few, big, colour-coded), then the
 * chosen form replaces it in place. Saving never moves you away from where you
 * were; a toast confirms it and offers View and Undo (peak-end, error recovery).
 * The sheets load on the first tap of +, so every screen opens faster; the
 * service worker precaches them with /app/add, so Add also works offline.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import type { AddKind, AddOptions } from "./AddForms";
export { ADD_KINDS } from "./kinds";

const loadSheets = () => import("./AddSheets");
const AddSheets = dynamic(loadSheets, { ssr: false });

type Open = (kind?: AddKind, opts?: AddOptions) => void;
const AddContext = createContext<Open>(() => {});
/** Opens the Add sheet: with a kind, straight to that form. */
export const useAdd = () => useContext(AddContext);

const DayContext = createContext<(day: string | null) => void>(() => {});
/**
 * A screen that shows one day (the calendar) says which, so + starts there too, like the
 * screen's own "Add plan" (WCW-247). `null` while the day is today: then nothing is chosen.
 */
export function useDayInView(day: string | null) {
  const say = useContext(DayContext);
  useEffect(() => {
    say(day);
    return () => say(null);
  }, [say, day]);
}

export function AddProvider({ children }: { children: ReactNode }) {
  const [step, setStep] = useState<"pick" | AddKind | null>(null);
  const [opts, setOpts] = useState<AddOptions>({});
  const [nonce, setNonce] = useState(0);
  const inView = useRef<string | null>(null);
  const say = useCallback((day: string | null) => { inView.current = day; }, []);
  const open = useCallback<Open>((kind, o = {}) => {
    setOpts(inView.current ? { day: inView.current, ...o } : o);
    setNonce((n) => n + 1); // every opening starts with an empty form
    setStep(kind ?? "pick");
  }, []);
  const value = useMemo(() => open, [open]);
  // Warm the sheets once the screen is idle: the first tap of + opens instantly,
  // and the service worker caches them so Add works offline too.
  useEffect(() => {
    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number };
    const id = w.requestIdleCallback ? w.requestIdleCallback(() => void loadSheets()) : window.setTimeout(() => void loadSheets(), 1500);
    return () => { if (!w.requestIdleCallback) clearTimeout(id); };
  }, []);
  return (
    <AddContext.Provider value={value}>
      <DayContext.Provider value={say}>{children}</DayContext.Provider>
      {nonce > 0 && <AddSheets step={step} setStep={setStep} opts={opts} nonce={nonce} />}
    </AddContext.Provider>
  );
}
