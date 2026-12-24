"use client";
/** A stamp of the logging streak (WCW-222): a perforated edge, its print, and how many days it stands for. */
import { REWARDS, type RewardId } from "@/lib/domain/logStreak";
import { STAMPS, stampSvg } from "@/lib/streakStamps";
import "./stamp.css";

/**
 * `inked`: how much of it is printed, 0 to 1. A stamp you're on the way to fills from the bottom,
 * a day at a time; what isn't printed yet shows as a pale trace. Always decorative: say what it is beside it.
 */
export function Stamp({ id, inked = 1, className }: { id: RewardId; inked?: number; className?: string }) {
  const at = REWARDS.find((r) => r.id === id)!.at;
  const print = { __html: stampSvg(id) };
  const done = inked >= 1;
  return (
    <span className={`stamp${className ? ` ${className}` : ""}`} data-done={done || undefined} aria-hidden>
      <span className="stamp-paper">
        <span className="stamp-print">
          {!done && <span className="stamp-trace" dangerouslySetInnerHTML={print} />}
          {inked > 0 && <span className="stamp-ink" style={{ background: STAMPS[id].paper, clipPath: done ? undefined : `inset(${Math.round((1 - inked) * 100)}% 0 0 0)` }} dangerouslySetInnerHTML={print} />}
        </span>
        <span className="stamp-value">{at}</span>
      </span>
    </span>
  );
}
