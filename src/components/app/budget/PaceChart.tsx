import type { CSSProperties } from "react";
import { HStack } from "@astryxdesign/core/HStack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { tr } from "@/lib/i18n";

/**
 * The month as a running total (WCW-150): a solid line of what was spent up to
 * today, a dashed line on to the month's end at today's pace, and the plan as a
 * dashed ceiling. Every mark carries its own label; the chart shares the
 * headline's basis. Lines are SVG stretched to the box (strokes keep their
 * width); labels are HTML so the text never stretches. `before` is the month
 * before on the same basis, as a thin line behind (WCW-223). A spend goal knows
 * better where its month is heading (`end`; null = it can't be said) and whether
 * that is too much (`isOver`), and has a usual month behind it (WCW-227).
 */
export function PaceChart({ daily, before, beforeLabel = tr("the month before"), day, isPast, end, isOver, endLabel = (amount) => tr("{amount} at this pace", { amount }), ceiling, fmt, ceilingLabel, label }: {
  daily: number[]; before?: readonly number[]; beforeLabel?: string; day: number; isPast: boolean; end?: number | null; isOver?: boolean; endLabel?: (amount: string) => string;
  ceiling: number; fmt: (n: number) => string; ceilingLabel: string; label: string;
}) {
  const days = daily.length;
  const running = (xs: readonly number[]) => xs.reduce<number[]>((all, v) => [...all, all[all.length - 1] + v], [0]);
  const cum = running(daily);
  const then = before?.some((v) => v > 0) ? running(before) : null;
  const now = cum[day];
  const showPace = !isPast && now > 0 && day < days && (end === undefined ? day >= 3 && day < days - 4 : end !== null);
  const paceEnd = !showPace ? now : end ?? Math.round((now * days) / day);
  const yMax = Math.max(ceiling, paceEnd, now, then?.[then.length - 1] ?? 0, 1) * 1.12;
  const X = (d: number) => (100 * d) / days;
  const Y = (v: number) => 14 + (1 - v / yMax) * 82; // top 14 % kept for labels
  const pts = cum.slice(0, day + 1).map((v, d) => `${X(d).toFixed(2)},${Y(v).toFixed(2)}`);
  const area = `M0,96 L${pts.join(" L")} L${X(day).toFixed(2)},96 Z`;
  const paceOver = isOver ?? paceEnd > ceiling;
  // Too close to the top, or the plan's line would run through it: the label goes under the dot.
  const nearCeiling = Y(now) < 40 || (Y(ceiling) < Y(now) && Y(ceiling) > Y(now) - 27);
  const at = { "--at": day / days } as CSSProperties;
  return (
    <VStack gap={1}>
      <span className={`budget-pace${paceOver ? " is-over" : ""}`} style={at} role="img" aria-label={label}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          {then && <polyline className="budget-pace-before" points={then.map((v, d) => `${((100 * d) / (then.length - 1)).toFixed(2)},${Y(v).toFixed(2)}`).join(" ")} vectorEffect="non-scaling-stroke" />}
          <line className="budget-pace-ceiling" x1="0" x2="100" y1={Y(ceiling)} y2={Y(ceiling)} vectorEffect="non-scaling-stroke" />
          <path className="budget-pace-area" d={area} />
          {showPace && <line className="budget-pace-ahead" x1={X(day)} y1={Y(now)} x2="100" y2={Y(paceEnd)} vectorEffect="non-scaling-stroke" />}
          <polyline className="budget-pace-line" points={pts.join(" ")} vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="budget-pace-dot" style={{ insetBlockStart: `${Y(now)}%` }} aria-hidden />
        <span className={`budget-pace-note${nearCeiling ? " is-below" : ""}`} style={{ insetBlockStart: `${Y(now)}%` }} aria-hidden>
          <Text type="supporting" weight="semibold" hasTabularNumbers>{isPast ? tr("{amount} spent", { amount: fmt(now) }) : tr("{amount} so far", { amount: fmt(now) })}</Text>
        </span>
      </span>
      <span className="budget-axis" style={at} aria-hidden>
        {/* The ends give way to "Today" when it comes near them. */}
        {(isPast || day > 4) && <Text type="supporting" color="secondary">1</Text>}
        {!isPast && <span className="budget-axis-today"><Text type="supporting" weight="semibold">{tr("Today")}</Text></span>}
        {(isPast || day < days - 6) && <Text type="supporting" color="secondary">{days}</Text>}
      </span>
      {/* The dashed lines are named in a key under the chart, so no label ever sits on another. */}
      <HStack gap={3} wrap="wrap" className="budget-pace-key" aria-hidden>
        <HStack gap={1.5} vAlign="center"><span className="budget-key-line" /><Text type="supporting" color="secondary" hasTabularNumbers>{ceilingLabel}</Text></HStack>
        {then && <HStack gap={1.5} vAlign="center"><span className="budget-key-line is-before" /><Text type="supporting" color="secondary" hasTabularNumbers>{beforeLabel}</Text></HStack>}
        {showPace && <HStack gap={1.5} vAlign="center"><span className={`budget-key-line is-ahead${paceOver ? " is-over" : ""}`} /><Text type="supporting" weight="semibold" hasTabularNumbers className={paceOver ? "money-neg" : undefined}>{endLabel(fmt(paceEnd))}</Text></HStack>}
      </HStack>
    </VStack>
  );
}
