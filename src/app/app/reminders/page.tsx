"use client";
/**
 * Don't forget (WCW-224, Plamen 2026-12-24: "reminders for events and things happening in longer
 * period of time and easy to forget as car insurance some annual doctor visit"). What is up now,
 * the year ahead on a string, what comes later, and ideas for what else to hang on it. Everything
 * here is kept off the to-do lists until its time.
 */
import { Suspense, useEffect, useRef, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Icon } from "@astryxdesign/core/Icon";
import { List } from "@astryxdesign/core/List";
import { Skeleton } from "@astryxdesign/core/Skeleton";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useAdd } from "@/components/app/add/AddSheet";
import { Ideas } from "@/components/app/remind/Ideas";
import { AlertsNote } from "@/components/app/remind/AlertsNote";
import { useReminders, useRestingRows } from "@/components/app/remind/rows";
import { YearLine } from "@/components/app/remind/YearLine";
import "@/components/app/remind/remind.css";
import { useGlide } from "@/components/ui/Glide";
import { GlideCard } from "@/components/ui/GlideCard";
import { glyph } from "@/components/ui/glyph";
import { HoldMenu } from "@/components/ui/ItemMenu";
import { PageHeader, SectionHeader, SpaceFilter, useTaskMenu, useTaskRows } from "@/components/ui/kit";
import { todayISO } from "@/lib/dates";
import { tr } from "@/lib/i18n";
import { markJustAdded, useShowJustAdded } from "@/lib/justAdded";
import { haptic } from "@/lib/prefs";
import { tipDone } from "@/lib/tips";
import { actions, useAppState, type State, type Task } from "@/lib/store";

export default function RemindersPage() {
  return (
    <Suspense fallback={<Skeleton height={320} />}>
      <Reminders />
    </Suspense>
  );
}

function Reminders() {
  const s = useAppState();
  // An alert opens the page with the reminder it is about: its row is shown (push-send, ?r=).
  const asked = useSearchParams().get("r");
  return s ? <Page s={s} asked={asked} /> : null;
}

function Page({ s, asked }: { s: State; asked: string | null }) {
  const add = useAdd();
  const glide = useGlide();
  const menu = useTaskMenu();
  const today = todayISO();
  const { list, up, later, done } = useReminders(s, today);
  const many = s.spaces.length > 1 && !s.activeSpaceId;
  const row = useTaskRows(s, many);
  const rest = useRestingRows(s, many);
  useShowJustAdded();
  // From an alert: shown even when the page was left on another space.
  const hidden = !!asked && !!s.activeSpaceId && s.tasks.some((t) => t.id === asked && t.spaceId !== s.activeSpaceId);
  const opened = useRef<string | null>(null);
  useEffect(() => { if (asked) markJustAdded(asked); }, [asked]);
  // Once, as you arrive: picking a space afterwards is yours to do.
  const known = !!asked && s.tasks.some((t) => t.id === asked);
  useEffect(() => {
    if (!known || opened.current === asked) return;
    opened.current = asked;
    if (hidden) actions.setActiveSpace(null);
  }, [known, hidden, asked]);
  const rows = (items: Task[], draw: (t: Task) => ReactNode) => (
    <GlideCard padding={0}><HoldMenu {...menu}><List hasDividers animatedLayout={glide}>{items.map(draw)}</List></HoldMenu></GlideCard>
  );
  const open = up.length + later.length > 0;
  return (
    <VStack gap={6}>
      <PageHeader
        back
        title={tr("Don’t forget")}
        subtitle={tr("Things that come round once in a while. Quiet until it’s time, then on Today.")}
        end={<Button variant={open ? "secondary" : "primary"} label={tr("Add")} aria-label={tr("Add reminder")} icon={<Icon icon={glyph("plus")} />} onClick={() => add("reminder")} />}
      />
      {s.spaces.length > 1 && <SpaceFilter s={s} />}
      {up.length > 0 && (
        <VStack gap={3} as="section" aria-labelledby="remind-now">
          <SectionHeader id="remind-now" title={tr("Now")} />
          {rows(up, row)}
        </VStack>
      )}
      <Card padding={4} data-tour="year-ahead">
        <VStack gap={3}>
          <YearLine list={list} today={today} onOpen={(ids) => { haptic("tap"); tipDone("reminder-month"); markJustAdded(ids); }} />
          {!open && <Text color="secondary" textWrap="pretty">{tr("Nothing on the string yet. Pick something below and it hangs here until its month.")}</Text>}
        </VStack>
      </Card>
      {later.length > 0 && (
        <VStack gap={3} as="section" aria-labelledby="remind-later">
          <SectionHeader id="remind-later" title={tr("Later")} />
          {rows(later, rest)}
        </VStack>
      )}
      {open && <AlertsNote />}
      <VStack gap={3} as="section" aria-labelledby="remind-ideas">
        <SectionHeader id="remind-ideas" title={tr("Easy to forget")} />
        <Ideas have={[...up, ...later].map((t) => t.title)} />
      </VStack>
      {done.length > 0 && (
        <VStack gap={3} as="section" aria-labelledby="remind-done">
          <SectionHeader id="remind-done" title={tr("Done · {n}", { n: done.length })} />
          {rows(done, row)}
        </VStack>
      )}
    </VStack>
  );
}
