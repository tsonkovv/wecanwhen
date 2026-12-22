"use client";
import { useEffect } from "react";
import { onAppPort } from "@/lib/appPort";
import { activeLang, useI18n } from "@/lib/i18n";
import { getState, useAppState } from "@/lib/store";
import { updateWidget } from "@/lib/widgetFeed";

/** Keeps the Android home screen widget current (WCW-208): on every change, when Chrome connects the app, and when the app comes to the front. */
export function WidgetWatch() {
  const s = useAppState();
  const i18n = useI18n();
  useEffect(() => { updateWidget(s, activeLang()); }, [s, i18n]);
  useEffect(() => {
    const again = () => updateWidget(getState(), activeLang());
    const off = onAppPort(again);
    document.addEventListener("visibilitychange", again);
    return () => { off(); document.removeEventListener("visibilitychange", again); };
  }, []);
  return null;
}
