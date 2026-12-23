"use client";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack } from "@astryxdesign/core/HStack";
import { List, ListItem } from "@astryxdesign/core/List";
import { Icon } from "@astryxdesign/core/Icon";
import { FitSegmented } from "@/components/ui/FitSegmented";
import { Selector } from "@astryxdesign/core/Selector";
import { Switch } from "@astryxdesign/core/Switch";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { ThemeControl } from "@/components/ThemeControl";
import { AvatarPicker } from "@/components/app/AvatarPicker";
import { pressable } from "@/lib/press";
import { useTodayPro } from "@/lib/todayPro";
import { glyph } from "@/components/ui/glyph";
import { PageHeader, SectionHeader, Tile, useUndoToast } from "@/components/ui/kit";
import { addDays, fmtDateShort, fmtTime, startOfWeek, todayISO, atLocal } from "@/lib/dates";
import {
  ACCENTS, DEFAULT_PREFS, LOOKS, getPrefs, haptic, localeWeekStart, resetPrefs, setPrefs, usePrefs, weekStartDay,
  type Clock, type Feature, type Prefs, type StartScreen, type TextSize, type TodayCard, type WeekStart,
} from "@/lib/prefs";
import { AREA_MAX, WORK, cleanArea, type Work } from "@/lib/aboutYou";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useState } from "react";
import { MEALS } from "@/lib/domain/mealFlag";
import { enableMeals, mealCountNote } from "@/lib/meals";
import { LANGUAGES, COMPLETE, langFromPhone, msg, useI18n, type Lang } from "@/lib/i18n";
import { metaLine } from "@/components/ui/MetaLine";

const DAY_NAME = { 0: msg("Sunday"), 1: msg("Monday"), 6: msg("Saturday") } as const;

const FEATURES: { f: Feature; label: string; description: string }[] = [
  { f: "shopping", label: msg("Shopping list"), description: msg("Things to buy, ticked off in the shop") },
  { f: "polls", label: msg("Polls"), description: msg("Vote on dates and ideas in shared spaces") },
  { f: "expenses", label: msg("Costs"), description: msg("Split costs and settle up") },
  { f: "notes", label: msg("Notes"), description: msg("Door codes, ideas, gift lists") },
];

const TODAY: { c: TodayCard; label: string }[] = [
  { c: "next", label: msg("Next shared time") },
  { c: "upcoming", label: msg("Coming up this week") },
  { c: "tasks", label: msg("To do") },
];

/**
 * Settings (WCW-035): make the app fit how you use it. Grouped like phone
 * settings, every change applies at once with a live preview, nothing needs a
 * Save button. These choices belong to this device and never leave it; they are
 * not part of backups or sync.
 */
export default function SettingsPage() {
  const p = usePrefs();
  const { tr } = useI18n();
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
  const accentLabel = (a: (typeof ACCENTS)[number]) => (a.id === "plum" && p.look !== "paper" ? tr("Style") : tr(a.label));
  const flip = <T extends string>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  // Setup answers aren't settings: they don't count as changes and survive a reset.
  const changed = JSON.stringify({ ...p, work: null, language: DEFAULT_PREFS.language }) !== JSON.stringify(DEFAULT_PREFS);
  const pro = useTodayPro();
  const arranged = pro && !!p.todayLayout;
  const openArrange = () => { try { sessionStorage.setItem("wcw-arrange", "1"); } catch { /* blocked storage */ } };

  return (
    <VStack gap={6}>
      <PageHeader eyebrow={tr("You")} title={tr("Settings")} />
      <Text color="secondary" textWrap="pretty">{tr("Make WeCanWhen work the way you do. Changes apply straight away and stay on this phone.")}</Text>

      {/* ---------- Your picture (WCW-107) ---------- */}
      <VStack gap={3} as="section" aria-labelledby="pic-h" id="picture">
        <SectionHeader id="pic-h" title={tr("Your picture")} />
        <AvatarPicker />
      </VStack>

      {/* ---------- Language (WCW-099) ---------- */}
      <LanguagePicker />

      {/* ---------- Notifications (WCW-059): account-wide, so they have their own page ---------- */}
      <Card padding={0}>
        <List aria-label={tr("Notifications, tips and help")}>
        <ListItem
          href="/app/notifications"
          startContent={<Tile hue="purple"><Icon icon={glyph("bell")} /></Tile>}
          label={<Text weight="semibold">{tr("Notifications")}</Text>}
          description={metaLine(tr("Plans, polls, Who’s in and quiet hours"))}
          endContent={<Icon icon="chevronRight" color="secondary" />}
        />
        {/* Tips for hidden features (WCW-106): replay and practice */}
        <ListItem
          href="/app/tips"
          startContent={<Tile hue="purple"><Icon icon={glyph("info")} /></Tile>}
          label={<Text weight="semibold">{tr("Tips")}</Text>}
          description={metaLine(tr("Hold, swipe, paint and other things worth knowing"))}
          endContent={<Icon icon="chevronRight" color="secondary" />}
        />
        {/* Help (WCW-206): answers, search and the support email */}
        <ListItem
          href="/app/help"
          startContent={<Tile hue="purple"><Icon icon={glyph("book")} /></Tile>}
          label={<Text weight="semibold">{tr("Help")}</Text>}
          description={metaLine(tr("Shifts, links, Pro, refunds, your data"))}
          endContent={<Icon icon="chevronRight" color="secondary" />}
        />
        </List>
      </Card>
      {/* Sunday minute (WCW-160): opt-in, waits on Today, no alerts */}
      <Switch
        label={tr("Sunday minute")}
        description={tr("On Sundays, Today asks you to pick one plan for the week. No alerts.")}
        value={p.sundayMinute === true}
        onChange={(on) => change({ sundayMinute: on })}
        labelPosition="start" labelSpacing="spread"
        width="100%"
      />

      {/* ---------- Appearance ---------- */}
      <VStack gap={3} as="section" aria-labelledby="look-h">
        <SectionHeader id="look-h" title={tr("Appearance")} />
        <Text weight="semibold">{tr("Theme")}</Text>
        <ThemeControl />
        <VStack gap={2}>
          <Text weight="semibold" id="accent-l">{tr("Accent colour")}</Text>
          <div className="accent-row" role="radiogroup" aria-labelledby="accent-l">
            {ACCENTS.map((a) => (
              <button
                key={a.id}
                type="button"
                role="radio"
                aria-checked={p.accent === a.id}
                aria-label={accentLabel(a)}
                className="accent-swatch"
                {...pressable}
                data-swatch={a.id}
                onClick={() => p.accent !== a.id && change({ accent: a.id }, tr("Accent: {name}", { name: accentLabel(a) }))}
              >
                <span aria-hidden />
                <small>{accentLabel(a)}</small>
              </button>
            ))}
          </div>
        </VStack>
        <VStack gap={2}>
          <Text weight="semibold" id="look-l">{tr("Style")}</Text>
          <div className="accent-row look-row" role="radiogroup" aria-labelledby="look-l">
            {LOOKS.map((l) => (
              <button
                key={l.id}
                type="button"
                role="radio"
                aria-checked={p.look === l.id}
                aria-label={tr("{name} style", { name: tr(l.label) })}
                className="accent-swatch"
                {...pressable}
                data-look-swatch={l.id}
                onClick={() => p.look !== l.id && change({ look: l.id }, tr("{name} style", { name: tr(l.label) }))}
              >
                <span aria-hidden />
                <small>{tr(l.label)}</small>
              </button>
            ))}
          </div>
        </VStack>
        <Text weight="semibold">{tr("Text size")}</Text>
        <FitSegmented
          label={tr("Text size")}
          value={p.textSize}
          onChange={(v) => change({ textSize: v as TextSize })}
          options={[{ value: "s", label: tr("Small") }, { value: "m", label: tr("Default") }, { value: "l", label: tr("Large") }, { value: "xl", label: tr("Larger") }]}
        />
        <Card padding={4} variant="muted" aria-label={tr("Preview")}>
          <HStack gap={3} vAlign="center">
            <Tile hue="purple">{new Date(sample).getDate()}</Tile>
            <VStack gap={0.5}>
              <Text weight="semibold">{tr("Dinner at Lina’s")}</Text>
              <Text type="supporting" color="secondary" hasTabularNumbers>{fmtDateShort(today)} · {fmtTime(sample)}</Text>
            </VStack>
            <span className="grow" />
            <span className="no-shrink"><Button variant="primary" label={tr("Going")} size="md" /></span>
          </HStack>
        </Card>
        <Switch
          label={tr("Reduce motion")}
          description={tr("Calmer screens: no page slides, bounces or celebrations. If your phone already asks for less motion, the app always follows it.")}
          value={p.motion === "reduced"}
          onChange={(on) => change({ motion: on ? "reduced" : "auto" })}
          labelPosition="start" labelSpacing="spread"
          width="100%"
        />
        <Switch
          label={tr("Vibration")}
          description={tr("A small tick when you tick something off, vote or make a plan. On iPhone it needs iOS 18 or later.")}
          value={p.haptics}
          onChange={(on) => change({ haptics: on })}
          labelPosition="start" labelSpacing="spread"
          width="100%"
        />
      </VStack>

      {/* ---------- Calendar and time ---------- */}
      <VStack gap={3} as="section" aria-labelledby="time-h">
        <SectionHeader id="time-h" title={tr("Calendar and time")} />
        <Selector
          label={tr("Week starts on")}
          value={p.weekStart}
          onChange={(v) => v && change({ weekStart: v as WeekStart })}
          options={[
            { value: "auto", label: tr("Automatic ({day})", { day: tr(DAY_NAME[localeWeekStart()]) }) },
            { value: "mon", label: tr("Monday") },
            { value: "sun", label: tr("Sunday") },
            { value: "sat", label: tr("Saturday") },
          ]}
          presentation="adaptive"
        />
        <Text weight="semibold">{tr("Clock")}</Text>
        <FitSegmented
          label={tr("Clock")}
          value={p.clock}
          onChange={(v) => change({ clock: v as Clock })}
          options={[{ value: "auto", label: tr("Automatic") }, { value: "12", label: tr("12-hour") }, { value: "24", label: tr("24-hour") }]}
        />
        <Text type="supporting" color="secondary" hasTabularNumbers>
          {tr("Next week starts {date}. Times look like {time}.", { date: fmtDateShort(weekFrom), time: fmtTime(sample) })}
        </Text>
      </VStack>

      {/* ---------- Home ---------- */}
      <VStack gap={3} as="section" aria-labelledby="home-h">
        <SectionHeader id="home-h" title={tr("Home")} />
        <Selector
          label={tr("Open the app on")}
          value={p.startScreen}
          onChange={(v) => v && change({ startScreen: v as StartScreen })}
          options={[
            { value: "today", label: tr("Today") },
            { value: "calendar", label: tr("Calendar") },
            { value: "find-time", label: tr("Find time") },
            { value: "spaces", label: tr("Spaces") },
          ]}
          presentation="adaptive"
        />
        {arranged ? (
          <Card padding={4}>
            <HStack gap={3} vAlign="center" justify="between">
              <VStack gap={0.5}>
                <Text weight="semibold">{tr("Today, your way")}</Text>
                <Text type="supporting" color="secondary">{tr("You chose which cards show and their order.")}</Text>
              </VStack>
              <Button variant="secondary" label={tr("Arrange Today")} href="/app" onClick={openArrange} />
            </HStack>
          </Card>
        ) : (
          <Card padding={4}>
            <VStack gap={3}>
              <Text weight="semibold">{tr("Show on Today")}</Text>
              {TODAY.map(({ c, label }) => {
                const on = !p.todayHidden.includes(c);
                return <Switch key={c} label={tr(label)} value={on} onChange={() => change({ todayHidden: flip(p.todayHidden, c) })} labelPosition="start" labelSpacing="spread" width="100%" />;
              })}
              {pro && <HStack><Button variant="ghost" label={tr("Arrange every card")} icon={<Icon icon={glyph("sliders")} />} href="/app" onClick={openArrange} /></HStack>}
            </VStack>
          </Card>
        )}
      </VStack>

      {/* ---------- About you (WCW-061) ---------- */}
      <VStack gap={3} as="section" aria-labelledby="about-h">
        <SectionHeader id="about-h" title={tr("About you")} />
        <Selector
          label={tr("When you work")}
          value={p.work ?? "unset"}
          onChange={(v) => v && change({ work: v === "unset" ? null : (v as Work) })}
          options={[{ value: "unset", label: tr("Not set") }, ...WORK.map((w) => ({ value: w.id, label: tr(w.label) }))]}
          presentation="adaptive"
        />
        <AreaField value={p.area} onSave={(area) => change({ area })} />
        <Text type="supporting" color="secondary" textWrap="pretty">{tr("Only on this phone. Never uploaded or shown to people in your spaces.")}</Text>
      </VStack>

      {/* ---------- Features ---------- */}
      <VStack gap={3} as="section" aria-labelledby="feat-h">
        <SectionHeader id="feat-h" title={tr("Features you use")} />
        <Text color="secondary" textWrap="pretty">{tr("Switch off what you don’t need. It disappears from Today, Add and your spaces. Nothing is deleted, and other people in your spaces still see it.")}</Text>
        <Card padding={4}>
          <VStack gap={3}>
            {FEATURES.map(({ f, label, description }) => {
              const on = !p.hidden.includes(f);
              return (
                <Switch
                  key={f}
                  label={tr(label)}
                  description={tr(description)}
                  value={on}
                  onChange={() => change({ hidden: flip(p.hidden, f) }, on ? tr("{name} hidden", { name: tr(label) }) : undefined)}
                  labelPosition="start" labelSpacing="spread"
                  width="100%"
                />
              );
            })}
            {MEALS && (
              <Switch
                label={tr("Meals (beta)")}
                description={[tr("Plan dinners on evenings you share, with one shopping list"), mealCountNote()].filter(Boolean).join(" ")}
                value={p.meals === true}
                onChange={(on) => { if (on) enableMeals(); else change({ meals: false }, tr("{name} hidden", { name: tr("Meals") })); }}
                labelPosition="start" labelSpacing="spread"
                width="100%"
              />
            )}
          </VStack>
        </Card>
      </VStack>

      {changed && (
        <HStack>
          <Button
            variant="secondary"
            label={tr("Reset all settings")}
            icon={<Icon icon={glyph("undo")} />}
            onClick={() => {
              const before = getPrefs();
              resetPrefs();
              toast(tr("Settings reset"), () => setPrefs(before));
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
  const { tr } = useI18n();
  const save = () => { const next = cleanArea(draft); if (next !== value) onSave(next); };
  return (
    <TextInput
      label={tr("Town or area")}
      isOptional
      description={tr("For your time zone and places to meet. No street address needed.")}
      value={draft}
      onChange={(v) => setDraft(v.slice(0, AREA_MAX))}
      onBlur={save}
      onEnter={save}
      placeholder={tr("Town or neighbourhood")}
      autoComplete="address-level2"
      width="100%"
    />
  );
}

/**
 * App language (WCW-099). "Automatic" follows the phone, but only to a language
 * that is translated in full; the others can be chosen here and say they're partial.
 * Names stay in their own language, so anyone can find theirs.
 */
function LanguagePicker() {
  const p = usePrefs();
  const { tr } = useI18n();
  const phone = LANGUAGES.find((l) => l.id === langFromPhone())!;
  const partial = (id: Lang) => !COMPLETE.includes(id);
  return (
    <VStack gap={2} as="section" aria-labelledby="lang-h">
      <SectionHeader id="lang-h" title={tr("Language")} />
      <Selector
        label={tr("App language")}
        value={p.language}
        onChange={(v) => {
          if (!v || v === p.language) return;
          setPrefs({ language: v as Prefs["language"] });
          haptic("tap");
        }}
        options={[
          { value: "auto", label: tr("Automatic ({language})", { language: phone.name }) },
          ...LANGUAGES.map((l) => ({ value: l.id, label: partial(l.id) ? `${l.name} · ${tr("partly translated")}` : l.name })),
        ]}
        presentation="adaptive"
      />
      {p.language !== "auto" && partial(p.language) && (
        <Text type="supporting" color="secondary" textWrap="pretty">{tr("Some screens are still in English while we finish the translation.")}</Text>
      )}
    </VStack>
  );
}
