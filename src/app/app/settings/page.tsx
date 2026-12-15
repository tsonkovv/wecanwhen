"use client";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack } from "@astryxdesign/core/HStack";
import { List, ListItem } from "@astryxdesign/core/List";
import { Icon } from "@astryxdesign/core/Icon";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { Selector } from "@astryxdesign/core/Selector";
import { Switch } from "@astryxdesign/core/Switch";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { ThemeControl } from "@/components/ThemeControl";
import { useTodayPro } from "@/lib/todayPro";
import { glyph } from "@/components/ui/glyph";
import { PageHeader, SectionHeader, Tile, useUndoToast } from "@/components/ui/kit";
import { addDays, fmtDateShort, fmtTime, startOfWeek, todayISO, atLocal } from "@/lib/dates";
import {
  ACCENTS, DEFAULT_PREFS, LOOKS, getPrefs, haptic, localeWeekStart, resetPrefs, setPrefs, usePrefs, weekStartDay,
  type Clock, type Feature, type Prefs, type StartScreen, type TextSize, type TodayCard, type WeekStart,
} from "@/lib/prefs";
import { AGE_RANGES, AREA_MAX, WORK, cleanArea, type AgeRange, type Work } from "@/lib/aboutYou";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useState } from "react";

const DAY_NAME = { 0: "Sunday", 1: "Monday", 6: "Saturday" } as const;

const FEATURES: { f: Feature; label: string; description: string }[] = [
  { f: "shopping", label: "Shopping list", description: "Things to buy, ticked off in the shop" },
  { f: "polls", label: "Polls", description: "Vote on dates and ideas in shared spaces" },
  { f: "expenses", label: "Expenses", description: "Split costs and settle up" },
  { f: "notes", label: "Notes", description: "Door codes, ideas, gift lists" },
];

const TODAY: { c: TodayCard; label: string }[] = [
  { c: "next", label: "Next shared time" },
  { c: "upcoming", label: "Coming up this week" },
  { c: "tasks", label: "To do" },
];

/**
 * Settings (WCW-035): make the app fit how you use it. Grouped like phone
 * settings, every change applies at once with a live preview, nothing needs a
 * Save button. These choices belong to this device and never leave it; they are
 * not part of backups or sync.
 */
export default function SettingsPage() {
  const p = usePrefs();
  const toast = useUndoToast();
  const today = todayISO();
  const first = weekStartDay(p);
  const weekFrom = startOfWeek(addDays(today, 7), first);
  const sample = atLocal(today, "18:30");

  /** Apply a change now and offer Undo for the ones that change the whole app. */
  const change = (patch: Partial<Prefs>, message?: string) => {
    const before = getPrefs();
    setPrefs(patch);
    haptic("tap");
    if (message) toast(message, () => setPrefs(before));
  };
  // With a style other than Paper, the first accent is that style's own colour.
  const accentLabel = (a: (typeof ACCENTS)[number]) => (a.id === "plum" && p.look !== "paper" ? "Style" : a.label);
  const flip = <T extends string>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  // Setup answers aren't settings: they don't count as changes and survive a reset.
  const changed = JSON.stringify({ ...p, work: null, ageRange: null }) !== JSON.stringify(DEFAULT_PREFS);
  const pro = useTodayPro();
  const arranged = pro && !!p.todayLayout;
  const openArrange = () => { try { sessionStorage.setItem("wcw-arrange", "1"); } catch { /* blocked storage */ } };

  return (
    <VStack gap={6}>
      <PageHeader eyebrow="You" title="Settings" />
      <Text color="secondary" textWrap="pretty">Make WeCanWhen work the way you do. Changes apply straight away and stay on this phone.</Text>

      {/* ---------- Notifications (WCW-059): account-wide, so they have their own page ---------- */}
      <Card padding={0}>
        <List aria-label="Notifications">
        <ListItem
          href="/app/notifications"
          startContent={<Tile hue="purple"><Icon icon={glyph("bell")} /></Tile>}
          label={<Text weight="semibold">Notifications</Text>}
          description="Plans, polls, Who’s in and quiet hours"
          endContent={<Icon icon="chevronRight" color="secondary" />}
        />
        </List>
      </Card>

      {/* ---------- Appearance ---------- */}
      <VStack gap={3} as="section" aria-labelledby="look-h">
        <SectionHeader id="look-h" title="Appearance" />
        <Text weight="semibold">Theme</Text>
        <ThemeControl />
        <VStack gap={2}>
          <Text weight="semibold" id="accent-l">Accent colour</Text>
          <div className="accent-row" role="radiogroup" aria-labelledby="accent-l">
            {ACCENTS.map((a) => (
              <button
                key={a.id}
                type="button"
                role="radio"
                aria-checked={p.accent === a.id}
                aria-label={accentLabel(a)}
                className="accent-swatch"
                data-swatch={a.id}
                onClick={() => p.accent !== a.id && change({ accent: a.id }, `${a.label} accent`)}
              >
                <span aria-hidden />
                <small>{accentLabel(a)}</small>
              </button>
            ))}
          </div>
        </VStack>
        <VStack gap={2}>
          <Text weight="semibold" id="look-l">Style</Text>
          <div className="accent-row look-row" role="radiogroup" aria-labelledby="look-l">
            {LOOKS.map((l) => (
              <button
                key={l.id}
                type="button"
                role="radio"
                aria-checked={p.look === l.id}
                aria-label={`${l.label} style`}
                className="accent-swatch"
                data-look-swatch={l.id}
                onClick={() => p.look !== l.id && change({ look: l.id }, `${l.label} style`)}
              >
                <span aria-hidden />
                <small>{l.label}</small>
              </button>
            ))}
          </div>
        </VStack>
        <Text weight="semibold">Text size</Text>
        <SegmentedControl label="Text size" value={p.textSize} onChange={(v) => change({ textSize: v as TextSize })} layout="fill">
          <SegmentedControlItem value="s" label="Small" />
          <SegmentedControlItem value="m" label="Default" />
          <SegmentedControlItem value="l" label="Large" />
          <SegmentedControlItem value="xl" label="Larger" />
        </SegmentedControl>
        <Card padding={4} variant="muted" aria-label="Preview">
          <HStack gap={3} vAlign="center">
            <Tile hue="purple">{new Date(sample).getDate()}</Tile>
            <VStack gap={0.5}>
              <Text weight="semibold">Dinner at Lina’s</Text>
              <Text type="supporting" color="secondary" hasTabularNumbers>{fmtDateShort(today)} · {fmtTime(sample)}</Text>
            </VStack>
            <span className="grow" />
            <Button variant="primary" label="Going" size="md" />
          </HStack>
        </Card>
        <Switch
          label="Reduce motion"
          description="Calmer screens: no page slides, bounces or celebrations. If your phone already asks for less motion, the app always follows it."
          value={p.motion === "reduced"}
          onChange={(on) => change({ motion: on ? "reduced" : "auto" })}
          labelPosition="start" labelSpacing="spread"
          width="100%"
        />
        <Switch
          label="Vibration"
          description="A small tick when you tick something off, vote or make a plan. On iPhone it needs iOS 18 or later."
          value={p.haptics}
          onChange={(on) => change({ haptics: on })}
          labelPosition="start" labelSpacing="spread"
          width="100%"
        />
      </VStack>

      {/* ---------- Calendar and time ---------- */}
      <VStack gap={3} as="section" aria-labelledby="time-h">
        <SectionHeader id="time-h" title="Calendar and time" />
        <Selector
          label="Week starts on"
          value={p.weekStart}
          onChange={(v) => v && change({ weekStart: v as WeekStart })}
          options={[
            { value: "auto", label: `Automatic (${DAY_NAME[localeWeekStart()]})` },
            { value: "mon", label: "Monday" },
            { value: "sun", label: "Sunday" },
            { value: "sat", label: "Saturday" },
          ]}
          presentation="adaptive"
        />
        <Text weight="semibold">Clock</Text>
        <SegmentedControl label="Clock" value={p.clock} onChange={(v) => change({ clock: v as Clock })} layout="fill">
          <SegmentedControlItem value="auto" label="Automatic" />
          <SegmentedControlItem value="12" label="12-hour" />
          <SegmentedControlItem value="24" label="24-hour" />
        </SegmentedControl>
        <Text type="supporting" color="secondary" hasTabularNumbers>
          Next week starts {fmtDateShort(weekFrom)}. Times look like {fmtTime(sample)}.
        </Text>
      </VStack>

      {/* ---------- Home ---------- */}
      <VStack gap={3} as="section" aria-labelledby="home-h">
        <SectionHeader id="home-h" title="Home" />
        <Selector
          label="Open the app on"
          value={p.startScreen}
          onChange={(v) => v && change({ startScreen: v as StartScreen })}
          options={[
            { value: "today", label: "Today" },
            { value: "calendar", label: "Calendar" },
            { value: "find-time", label: "Find time" },
            { value: "spaces", label: "Spaces" },
          ]}
          presentation="adaptive"
        />
        {arranged ? (
          <Card padding={4}>
            <HStack gap={3} vAlign="center" justify="between">
              <VStack gap={0.5}>
                <Text weight="semibold">Today, your way</Text>
                <Text type="supporting" color="secondary">You chose which cards show and their order.</Text>
              </VStack>
              <Button variant="secondary" label="Arrange Today" href="/app" onClick={openArrange} />
            </HStack>
          </Card>
        ) : (
          <Card padding={4}>
            <VStack gap={3}>
              <Text weight="semibold">Show on Today</Text>
              {TODAY.map(({ c, label }) => {
                const on = !p.todayHidden.includes(c);
                return <Switch key={c} label={label} value={on} onChange={() => change({ todayHidden: flip(p.todayHidden, c) })} labelPosition="start" labelSpacing="spread" width="100%" />;
              })}
              {pro && <HStack><Button variant="ghost" label="Arrange every card" icon={<Icon icon={glyph("sliders")} />} href="/app" onClick={openArrange} /></HStack>}
            </VStack>
          </Card>
        )}
      </VStack>

      {/* ---------- About you (WCW-061) ---------- */}
      <VStack gap={3} as="section" aria-labelledby="about-h">
        <SectionHeader id="about-h" title="About you" />
        <Selector
          label="When you work"
          value={p.work ?? "unset"}
          onChange={(v) => v && change({ work: v === "unset" ? null : (v as Work) })}
          options={[{ value: "unset", label: "Not set" }, ...WORK.map((w) => ({ value: w.id, label: w.label }))]}
          presentation="adaptive"
        />
        <Selector
          label="Age range"
          value={p.ageRange ?? "unset"}
          onChange={(v) => v && change({ ageRange: v === "unset" ? null : (v as AgeRange) })}
          options={[{ value: "unset", label: "Not set" }, ...AGE_RANGES.map((a) => ({ value: a.id, label: a.label }))]}
          presentation="adaptive"
        />
        <AreaField value={p.area} onSave={(area) => change({ area })} />
        <Text type="supporting" color="secondary" textWrap="pretty">Only on this phone. Never uploaded or shown to people in your spaces.</Text>
      </VStack>

      {/* ---------- Features ---------- */}
      <VStack gap={3} as="section" aria-labelledby="feat-h">
        <SectionHeader id="feat-h" title="Features you use" />
        <Text color="secondary" textWrap="pretty">Switch off what you don’t need. It disappears from Today, Add and your spaces. Nothing is deleted, and other people in your spaces still see it.</Text>
        <Card padding={4}>
          <VStack gap={3}>
            {FEATURES.map(({ f, label, description }) => {
              const on = !p.hidden.includes(f);
              return (
                <Switch
                  key={f}
                  label={label}
                  description={description}
                  value={on}
                  onChange={() => change({ hidden: flip(p.hidden, f) }, on ? `${label} hidden` : undefined)}
                  labelPosition="start" labelSpacing="spread"
                  width="100%"
                />
              );
            })}
          </VStack>
        </Card>
      </VStack>

      {changed && (
        <HStack>
          <Button
            variant="secondary"
            label="Reset all settings"
            icon={<Icon icon={glyph("undo")} />}
            onClick={() => {
              const before = getPrefs();
              resetPrefs();
              toast("Settings reset", () => setPrefs(before));
            }}
          />
        </HStack>
      )}
    </VStack>
  );
}

/** Town or area: saved when you leave the field or press Enter, empty clears it. */
function AreaField({ value, onSave }: { value: string | null; onSave: (area: string | null) => void }) {
  const [draft, setDraft] = useState(value ?? "");
  const save = () => { const next = cleanArea(draft); if (next !== value) onSave(next); };
  return (
    <TextInput
      label="Town or area"
      isOptional
      description="For your time zone and places to meet. No street address needed."
      value={draft}
      onChange={(v) => setDraft(v.slice(0, AREA_MAX))}
      onBlur={save}
      onEnter={save}
      placeholder="Town or neighbourhood"
      autoComplete="address-level2"
      width="100%"
    />
  );
}
