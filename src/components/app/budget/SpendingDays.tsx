"use client";
import { useState, type CSSProperties } from "react";
import { Card } from "@astryxdesign/core/Card";
import { HStack } from "@astryxdesign/core/HStack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { fmtDateShort, fmtWeekdayNarrow, parseISODate, startOfWeek, todayISO, weekDays } from "@/lib/dates";
import { categoryOf } from "@/lib/domain/budget";
import { busiestWeekday, quietDays, spendDays } from "@/lib/domain/budgetInsights";
import { formatLocale, tr, trn } from "@/lib/i18n";
import { haptic, usePrefs, weekStartDay } from "@/lib/prefs";
import { pressable } from "@/lib/press";
import { CostRows } from "./CostRows";
import type { BudgetRead } from "./read";
import "./budget-page.css";

const weekdayLong = (weekday: number) => new Date(Date.UTC(2024, 8, 1 + weekday)).toLocaleDateString(formatLocale(), { weekday: "long", timeZone: "UTC" }); // 1 September 2024 is a Sunday

/** When you spend (WCW-222): the month as a calendar, the darker the day the more it cost. A day opens to what it went on. */
export function SpendingDays({ b }: { b: BudgetRead }) {
  const [picked, setPicked] = useState<string | null>(null);
  const first = weekStartDay(usePrefs());
  const { m, costs, currency, fmt, whole } = b;
  if (!m || !m.spentMinor) return null;
  const days = spendDays(costs, currency, m.month);
  const iso = (day: number) => `${m.month}-${String(day).padStart(2, "0")}`;
  const lead = (parseISODate(iso(1)).getDay() - first + 7) % 7;
  const quiet = quietDays(days, m.day);
  // Rent and bills leave on their own date; the habit worth seeing is the day-to-day one.
  const habit = m.isPast ? null : busiestWeekday({ expenses: costs, currency, today: todayISO(), skip: (e) => m.fixedIds.has(categoryOf(e.title, m.lines) ?? "") });
  const day = picked?.startsWith(m.month) ? days[Number(picked.slice(8, 10)) - 1] : undefined;
  return (
    <Card padding={4} data-testid="budget-days">
      <VStack gap={3}>
        <VStack gap={0.5}>
          <Text weight="semibold" hasTabularNumbers>{trn(quiet, "{n} day without spending", "{n} days without spending")}</Text>
          {habit && <Text type="supporting" color="secondary" hasTabularNumbers textWrap="pretty">{tr("Busiest day of the week: {weekday}, about {amount} each time.", { weekday: weekdayLong(habit.weekday), amount: whole(habit.averageMinor) })}</Text>}
        </VStack>
        <div className="spend-days" role="group" aria-label={tr("When you spend")}>
          {weekDays(startOfWeek(iso(1), first)).map((d) => <span key={d} className="spend-weekday" aria-hidden><Text type="supporting" color="secondary">{fmtWeekdayNarrow(d)}</Text></span>)}
          {days.map((d) => {
            const at = iso(d.day), style = d.day === 1 && lead ? ({ gridColumnStart: lead + 1 } as CSSProperties) : undefined;
            const ahead = !m.isPast && d.day > m.day;
            if (!d.count) return <span key={at} className="spend-day" data-level="0" data-ahead={ahead || undefined} data-today={at === todayISO() || undefined} style={style} aria-hidden><span>{d.day}</span></span>;
            return (
              <button key={at} type="button" {...pressable} className="spend-day" data-level={d.level} data-ahead={ahead || undefined} data-today={at === todayISO() || undefined} style={style} aria-pressed={picked === at} aria-label={`${fmtDateShort(at)}: ${fmt(d.minor)}`} onClick={() => { haptic("tap"); setPicked(picked === at ? null : at); }}>
                <span>{d.day}</span>
              </button>
            );
          })}
        </div>
        {day?.count ? (
          <VStack gap={2} className="spend-picked" key={picked}>
            <HStack justify="between" vAlign="center" gap={2}>
              <Text weight="semibold">{fmtDateShort(picked!)}</Text>
              <Text weight="semibold" hasTabularNumbers>{fmt(day.minor)}</Text>
            </HStack>
            <CostRows b={b} costs={costs.filter((e) => e.date === picked)} label={fmtDateShort(picked!)} withDay={false} />
          </VStack>
        ) : (
          <HStack gap={2} vAlign="center" justify="between" wrap="wrap">
            <Text type="supporting" color="secondary">{tr("Tap a day to see its costs.")}</Text>
            <span className="spend-key" aria-hidden><Text type="supporting" color="secondary">{tr("less")}</Text>{[0, 1, 2, 3, 4].map((n) => <span key={n} data-level={n} />)}<Text type="supporting" color="secondary">{tr("more")}</Text></span>
          </HStack>
        )}
      </VStack>
    </Card>
  );
}
