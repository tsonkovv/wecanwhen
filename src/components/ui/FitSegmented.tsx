"use client";
import { useLayoutEffect, useRef, useState } from "react";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { Selector } from "@astryxdesign/core/Selector";
import { usePrefs } from "@/lib/prefs";

type Option = { value: string; label: string };

/** True when any segment's text is cut off (wider than its box). */
const anyCut = (root: HTMLElement) =>
  [...root.querySelectorAll<HTMLElement>('[role="radio"] *')].some((e) => e.children.length === 0 && !!e.textContent?.trim() && e.scrollWidth > e.clientWidth + 1);

/**
 * A segmented control that never shows a cut-off label (WCW-099, QA gate on PR 173).
 * Czech, Polish and Ukrainian words run longer than English, and Larger text makes
 * every label wider: when a segment can't fit its word, the same choice is offered as
 * a Selector instead. Checked before paint, again when the words, text size or width change.
 */
export function FitSegmented({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: Option[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const { textSize } = usePrefs();
  const words = options.map((o) => o.label).join("|");
  const [fit, setFit] = useState<{ key: string; ok: boolean } | null>(null);
  const [width, setWidth] = useState(0);
  const key = `${words}|${textSize}|${width}`;
  const ok = fit?.key === key ? fit.ok : true;

  useLayoutEffect(() => {
    if (fit?.key === key || !ref.current) return;
    setFit({ key, ok: !anyCut(ref.current) });
  }, [key, fit]);
  useLayoutEffect(() => {
    const onResize = () => setWidth(Math.round(window.innerWidth / 40));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  if (!ok) return <Selector label={label} value={value} onChange={(v) => v && onChange(v)} options={options} presentation="adaptive" />;
  return (
    <div ref={ref}>
      <SegmentedControl label={label} value={value} onChange={onChange} layout="fill">
        {options.map((o) => <SegmentedControlItem key={o.value} value={o.value} label={o.label} />)}
      </SegmentedControl>
    </div>
  );
}
