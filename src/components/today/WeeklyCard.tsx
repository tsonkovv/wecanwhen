"use client";
/**
 * One weekly card on Today (Simplify ship-now item 7, WCW-185): "Did it happen?", the
 * weekly minute and last month's recap used to stack as three cards. Now Today shows
 * the one that matters most right now (domain/simplify.ts weeklyQueue); the others
 * wait for a later visit. Each part keeps its own data, answers and counting, so
 * switching NEXT_PUBLIC_SIMPLIFY off brings the three cards back unchanged.
 */
import { useState } from "react";
import { usePrefs } from "@/lib/prefs";
import { weeklyQueue } from "@/lib/domain/simplify";
import { keptPlanFor } from "@/lib/planAnswer";
import type { State } from "@/lib/store";
import { KeptPrompt } from "./KeptPrompt";
import { MonthRecap, recapFor } from "./MonthRecap";
import { SundayMinute, minuteFor } from "./SundayMinute";

export function WeeklyCard({ s, now, today, where }: { s: State; now: number; today: string; /** Only plans in these spaces are asked about here. */ where?: (spaceId: string) => boolean }) {
  const prefs = usePrefs();
  // Decided once per visit: answering one part never swaps in another under the finger.
  const [first] = useState(() => weeklyQueue({
    kept: !!keptPlanFor(s, now, where),
    minute: !!minuteFor(s, today, prefs).step,
    recap: !!recapFor(s, today),
  })[0]);
  if (first === "kept") return <KeptPrompt s={s} now={now} today={today} where={where} />;
  if (first === "minute") return <SundayMinute s={s} now={now} today={today} />;
  if (first === "recap") return <MonthRecap s={s} today={today} />;
  return null;
}
