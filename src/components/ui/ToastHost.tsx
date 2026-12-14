"use client";
import { useEffect } from "react";
import { useToast } from "@astryxdesign/core/Toast";
import { connectToasts } from "./toast";

/** The real Astryx toast hook, loaded on demand by ToastMount (see ./toast). */
export function ToastHost() {
  const show = useToast();
  useEffect(() => {
    connectToasts(show);
    return () => connectToasts(null);
  }, [show]);
  return null;
}
