"use client";
import { useEffect } from "react";
import { recordError } from "@/lib/diagnostics";

/** Keeps a small on-device log of uncaught errors (never sent anywhere). */
export function ErrorCapture() {
  useEffect(() => {
    const onError = (e: ErrorEvent) => recordError("error", e.error ?? e.message);
    const onRejection = (e: PromiseRejectionEvent) => recordError("rejection", e.reason);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
