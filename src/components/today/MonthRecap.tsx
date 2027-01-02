"use client";
/**
 * Monthly together recap (roadmap 2026-12-20, C1): in the first week of a month Today
 * shows last month in numbers (shared plans, kept, hours together, weeks in a row) with
 * a picture to share. Only numbers and the month go in the picture: no names, no titles.
 * Seen once per month on this device.
 */
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { StackItem } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { Fold } from "@/components/ui/Fold";
import { glyph } from "@/components/ui/glyph";
import { Tile } from "@/components/ui/kit";
import { useToast } from "@/components/ui/toast";
import { fmtHours } from "@/lib/dates";
import { monthRecap, recapMonthFor, type MonthRecap as Recap } from "@/lib/domain/kept";
import { TOGETHER_SCORE } from "@/lib/domain/scoreFlag";
import { pausedDays } from "@/lib/lowDay";
import { keptLog } from "@/lib/planAnswer";
import { recapCardFile } from "@/lib/pollCard";
import { shareOrSave } from "@/lib/togetherCard";
import { haptic } from "@/lib/prefs";
import { countFunnelStep } from "@/lib/togetherCount";
import { formatLocale, tr, trn } from "@/lib/i18n";
import { ME, type State } from "@/lib/store";

const SEEN = "wcw-recap-seen";

const monthName = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m - 1, 15).toLocaleDateString(formatLocale(), { month: "long" });
};

function rowsOf(r: Recap) {
  return [
    { big: String(r.plans), label: trn(r.plans, "plan together", "plans together") },
    { big: String(r.kept), label: trn(r.kept, "kept", "kept") },
    ...(r.hours > 0 ? [{ big: fmtHours(r.hours * 3_600_000), label: tr("of time together") }] : []), // whole days have no hours
    ...(r.streak >= 2 ? [{ big: String(r.streak), label: trn(r.streak, "week in a row", "weeks in a row") }] : []),
  ];
}

/** A month in numbers. All-day entries are no plans of their own, unless somebody said that one happened; one I couldn't come to is not mine (WCW-261). */
function recapOf(s: State, month: string): Recap {
  const shared = new Map(s.spaces.filter((sp) => sp.kind !== "personal" && sp.members.some((m) => m.id !== ME)).map((sp) => [sp.id, sp.members.length] as const));
  const log = keptLog(s);
  return monthRecap(s.events.filter((e) => (TOGETHER_SCORE ? (!e.allDay || log[e.id]?.a === "kept") && e.rsvp?.[ME] !== "no" : !e.allDay)), shared, log, month, pausedDays(log, s));
}

/** Last month's recap when it is due and not seen on this device, or null (also used by the weekly card). */
export function recapFor(s: State, today: string): Recap | null {
  const month = recapMonthFor(today);
  if (!month) return null;
  try { if (localStorage.getItem(SEEN) === month) return null; } catch {}
  const r = recapOf(s, month);
  return r.plans > 0 ? r : null;
}

export function MonthRecap(props: { s: State; today: string }) {
  return <Fold>{useCard(props)}</Fold>;
}

/** The card, or null when there is nothing to show; Fold sees to how it comes and goes. */
function useCard({ s, today }: { s: State; today: string }) {
  const showToast = useToast();
  // Decided once; the numbers follow what is said about its plans meanwhile.
  const [month] = useState(() => recapFor(s, today)?.month);
  const [gone, setGone] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!month || gone) return null;
  const recap = recapOf(s, month);
  if (!recap.plans) return null;
  const title = tr("Your {month} together", { month: monthName(recap.month) });
  const rows = rowsOf(recap);

  const close = () => { try { localStorage.setItem(SEEN, recap.month); } catch {} haptic("soft"); setGone(true); };
  const share = async () => {
    setBusy(true);
    try {
      const dark = document.documentElement.dataset.theme === "dark" || matchMedia("(prefers-color-scheme: dark)").matches;
      const file = await recapCardFile({ title, rows, foot: tr("Time together, kept."), dark });
      const how = await shareOrSave(file, title);
      // WCW-199: the picture left the app (shared or saved); numbers only, never who or when.
      if (how !== "cancelled") countFunnelStep("recap_share");
      if (how === "saved") showToast({ body: tr("Picture saved.") });
    } catch {
      showToast({ body: tr("Could not make the picture.") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card padding={4} elevation="low" data-testid="month-recap">
      <HStack gap={3} vAlign="start">
        <Tile hue="purple"><Icon icon={glyph("calendarCheck")} /></Tile>
        <StackItem size="fill">
          <VStack gap={3}>
            <VStack gap={1}>
              <Text weight="semibold">{title}</Text>
              <Text type="supporting" color="secondary" textWrap="pretty">{rows.map((r) => `${r.big} ${r.label}`).join(" · ")}</Text>
            </VStack>
            <HStack gap={2} wrap="wrap">
              <Button variant="primary" label={tr("Share the picture")} icon={<Icon icon={glyph("share")} />} isLoading={busy} onClick={share} />
            </HStack>
          </VStack>
        </StackItem>
        <IconButton label={tr("Close")} icon={<Icon icon={glyph("x")} />} variant="ghost" size="md" onClick={close} />
      </HStack>
    </Card>
  );
}
