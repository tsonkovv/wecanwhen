"use client";
/**
 * Toasts without the toast system in the first load.
 *
 * Astryx's `useToast` pulls in the toast viewport, its gestures and its
 * layering code (~70 KB gzip) on every planner page, yet a toast only ever
 * appears after the user did something. `useToast()` here has the same shape
 * (call it, get a dismiss function back) but the real hook lives in
 * `ToastHost`, which loads on the first toast, or once the browser is idle so
 * the service worker caches it for offline use.
 *
 * `<ToastMount />` sits inside the app's <Theme>, so toasts keep their
 * caller's theme exactly as before.
 */
import { useEffect, useState, type ComponentType } from "react";
import type { ShowToastFn, ToastOptions } from "@astryxdesign/core/Toast";

type Pending = { options: ToastOptions; dismissed: boolean; dismiss?: () => void };

let show: ShowToastFn | null = null;
let pending: Pending[] = [];
let requestMount: (() => void) | null = null;
let mountRequested = false;

/** Called by ToastHost once the real toast hook is ready: shows anything queued meanwhile. */
export function connectToasts(fn: ShowToastFn | null) {
  show = fn;
  if (!fn) return;
  const queued = pending;
  pending = [];
  for (const p of queued) if (!p.dismissed) p.dismiss = fn(p.options);
}

function ensureMounted() {
  mountRequested = true;
  requestMount?.();
}

/** Dismissers of toasts that may still be on screen (a gone toast's dismisser does nothing). */
const live = new Set<() => void>();

/** Show a toast; returns a function that dismisses it (also works before it has appeared). */
export function showToast(options: ToastOptions): () => void {
  let inner: () => void;
  if (show) inner = show(options);
  else {
    const p: Pending = { options, dismissed: false };
    pending.push(p);
    ensureMounted();
    inner = () => {
      p.dismissed = true;
      p.dismiss?.();
    };
  }
  const dismiss = () => { live.delete(dismiss); inner(); };
  live.add(dismiss);
  return dismiss;
}

/**
 * Clears every toast. A sheet opening calls it (WCW-069): a toast left from the last
 * add would otherwise sit over the new sheet's fields.
 */
export function dismissToasts() {
  for (const d of [...live]) d();
}

/** Drop-in for Astryx's `useToast` (same call shape) without loading the toast system up front. */
export function useToast(): (options: ToastOptions) => () => void {
  return showToast;
}

/** Renders the real toast host on the first toast, or when the browser is idle. */
export function ToastMount() {
  const [Host, setHost] = useState<null | ComponentType>(null);
  useEffect(() => {
    let cancelled = false;
    let loading = false;
    const load = () => {
      if (loading) return;
      loading = true;
      import("./ToastHost")
        .then((m) => { if (!cancelled) setHost(() => m.ToastHost); })
        // Offline before the chunk was cached: try again on the next toast.
        .catch(() => { loading = false; });
    };
    requestMount = load;
    if (mountRequested || pending.length) load();
    const idle = typeof window.requestIdleCallback === "function"
      ? window.requestIdleCallback(load, { timeout: 4000 })
      : window.setTimeout(load, 2000);
    return () => {
      cancelled = true;
      requestMount = null;
      if (typeof window.cancelIdleCallback === "function") window.cancelIdleCallback(idle as number);
      else window.clearTimeout(idle as number);
    };
  }, []);
  return Host ? <Host /> : null;
}
