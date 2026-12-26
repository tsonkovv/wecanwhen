"use client";
import { useEffect, useState } from "react";

/**
 * The clock, read again every minute and whenever the page comes back into view: a page that was
 * left open never offers a time that has passed meanwhile (WCW-247). /t, Today, Find time and
 * Calendar read it (WCW-251), so they move on to the next day as well.
 */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const read = () => { if (document.visibilityState === "visible") setNow(Date.now()); };
    const id = window.setInterval(read, 60_000);
    document.addEventListener("visibilitychange", read);
    window.addEventListener("pageshow", read);
    return () => { window.clearInterval(id); document.removeEventListener("visibilitychange", read); window.removeEventListener("pageshow", read); };
  }, []);
  return now;
}
