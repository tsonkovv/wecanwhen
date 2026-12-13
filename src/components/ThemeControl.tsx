"use client";
import { useSyncExternalStore } from "react";

type Theme = "system" | "light" | "dark";
const KEY = "wcw-theme"; // keep in sync with the boot script in app/layout.tsx
const EVT = "wcw-theme-change";

const read = (): Theme => {
  const t = localStorage.getItem(KEY);
  return t === "light" || t === "dark" ? t : "system";
};
const subscribe = (cb: () => void) => {
  window.addEventListener(EVT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVT, cb);
    window.removeEventListener("storage", cb);
  };
};

/** Device-level preference until account settings exist (then sync per account). */
export function ThemeControl() {
  const theme = useSyncExternalStore(subscribe, read, () => "system" as Theme);
  const choose = (t: Theme) => {
    if (t === "system") {
      localStorage.removeItem(KEY);
      document.documentElement.removeAttribute("data-theme");
    } else {
      localStorage.setItem(KEY, t);
      document.documentElement.setAttribute("data-theme", t);
    }
    window.dispatchEvent(new Event(EVT));
  };
  return (
    <div className="chips" role="group" aria-label="Theme">
      {(["system", "light", "dark"] as const).map((t) => (
        <button key={t} type="button" className="chip" aria-pressed={theme === t} onClick={() => choose(t)}>
          {t === "system" ? "Follow system" : t[0].toUpperCase() + t.slice(1)}
        </button>
      ))}
    </div>
  );
}
