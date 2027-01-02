"use client";
import { useEffect } from "react";
import { keepAppOffline } from "@/lib/offlineApp";

/** The app was opened on this device: the service worker keeps all of it for offline use (WCW-225). */
export function OfflineReady() {
  useEffect(() => keepAppOffline(), []);
  return null;
}
