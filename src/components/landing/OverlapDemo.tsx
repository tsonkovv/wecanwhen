"use client";
import { useState } from "react";
import { Icon } from "@/components/Icon";

type St = "free" | "busy" | "unknown";
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const next: Record<St, St> = { unknown: "free", free: "busy", busy: "unknown" };
const label: Record<St, string> = { free: "Free", busy: "Busy", unknown: "?" };

export function OverlapDemo() {
  const [you, setYou] = useState<St[]>(["busy", "free", "free", "busy", "free", "free", "unknown"]);
  const [them, setThem] = useState<St[]>(["free", "busy", "free", "busy", "unknown", "busy", "free"]);
  const overlap = DAYS.map((_, i) => you[i] === "free" && them[i] === "free");
  const maybe = DAYS.map((_, i) => !overlap[i] && you[i] !== "busy" && them[i] !== "busy" && (you[i] === "free" || them[i] === "free"));
  const count = overlap.filter(Boolean).length;
  const row = (name: string, v: St[], set: (x: St[]) => void) => (
    <div className="lp-demo-row">
      <span className="lp-demo-who">{name}</span>
      {v.map((st, i) => (
        <button
          key={i}
          type="button"
          className={`lp-cell is-${st}`}
          aria-label={`${name}, ${DAYS[i]}: ${st}. Tap to change`}
          onClick={() => set(v.map((x, j) => (j === i ? next[x] : x)))}
        >
          {label[st]}
        </button>
      ))}
    </div>
  );
  return (
    <div className="lp-demo">
      <div className="lp-demo-row lp-demo-head" aria-hidden>
        <span />
        {DAYS.map((d) => <span key={d}>{d}</span>)}
      </div>
      {row("You", you, setYou)}
      {row("Jamie", them, setThem)}
      <div className="lp-demo-row lp-demo-result" aria-live="polite">
        <span className="lp-demo-who">Together</span>
        {overlap.map((o, i) => (
          <span key={i} className={`lp-cell ${o ? "is-overlap" : maybe[i] ? "is-maybe" : "is-none"}`} aria-label={`${DAYS[i]}: ${o ? "confirmed" : maybe[i] ? "maybe" : "no"}`}>
            {o ? <Icon name="check" size={20} strokeWidth={2.5} /> : maybe[i] ? "?" : "–"}
          </span>
        ))}
      </div>
      <p className="lp-demo-msg">
        {count === 0
          ? "No confirmed overlap yet. Tap the squares and watch it change."
          : `${count} day${count > 1 ? "s" : ""} you’re both actually free.`}{" "}
        <span className="lp-muted">A “?” never counts as free. We don’t guess.</span>
      </p>
    </div>
  );
}
