"use client";
/**
 * Arrange Today (WCW-057), built on Astryx's reorderable List so it moves like
 * every other list in the design system: hold a handle and drag (touch, pen or
 * mouse; the list scrolls near its edges), or activate a handle and use the
 * arrow keys, with announcements and an on-screen Done for taps alone. Cards
 * come off with a tap and go back on from the list below. Every change saves at
 * once on this device; nothing about it is shared with the people in your spaces.
 */
import { useEffect, useRef, type ReactNode } from "react";
import { createReorderable } from "@astryxdesign/core";
import { useAnimatedLayout } from "@astryxdesign/core/hooks";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { List, ListItem } from "@astryxdesign/core/List";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { SectionHeader, Tile } from "@/components/ui/kit";
import type { IconName } from "@/components/Icon";
import { haptic } from "@/lib/prefs";
import { hideWidget, moveShown, showWidget, visibleWidgets, WIDGET_META, type TodayLayout, type Widget } from "@/lib/todayLayout";

/** One icon and pastel per card: the same tiles the planner uses everywhere. */
const WIDGET_LOOK: Record<Widget, { icon: IconName; hue: "green" | "purple" | "orange" | "blue" | "yellow" | "pink" }> = {
  next: { icon: "calendarCheck", hue: "green" },
  tonight: { icon: "users", hue: "purple" },
  upcoming: { icon: "calendar", hue: "blue" },
  polls: { icon: "poll", hue: "orange" },
  tasks: { icon: "checkCircle", hue: "purple" },
  chores: { icon: "home", hue: "yellow" },
  shopping: { icon: "cart", hue: "blue" },
  balances: { icon: "coins", hue: "green" },
  together: { icon: "link", hue: "pink" },
  shifts: { icon: "clock", hue: "orange" },
  photos: { icon: "camera", hue: "pink" },
  hours: { icon: "clock", hue: "blue" },
  budget: { icon: "coins", hue: "yellow" },
};

export function TodayEditor({ layout, unavailable, onChange, onDone, onReset, isDefault }: {
  layout: TodayLayout;
  unavailable: Widget[];
  onChange: (l: TodayLayout) => void;
  onDone: () => void;
  onReset: () => void;
  isDefault: boolean;
}) {
  const shown = visibleWidgets(layout, unavailable);
  const off = layout.order.filter((w) => layout.hidden.includes(w) && !unavailable.includes(w));
  const heading = useRef<HTMLHeadingElement>(null);
  // Rows that come off, go back on or move glide on Astryx's shared motion (still under reduced motion).
  const area = useRef<HTMLDivElement>(null);
  const animatedLayout = useAnimatedLayout({ containerRef: area });
  // Astryx calls the latest onReorder given, so making it each render is fine.
  const reorderable = createReorderable<string>({
    onReorder: ({ key, to }) => {
      onChange(moveShown(layout, shown, shown.indexOf(key as Widget), to));
      haptic("success");
    },
    handle: { placement: "start", revealBehavior: "always" },
  });

  useEffect(() => { heading.current?.focus(); }, []);

  const row = (w: Widget, end: ReactNode) => (
    <ListItem
      key={w}
      itemKey={w}
      startContent={<Tile hue={WIDGET_LOOK[w].hue}><Icon icon={glyph(WIDGET_LOOK[w].icon)} /></Tile>}
      label={<Text weight="semibold">{WIDGET_META[w].label}</Text>}
      description={WIDGET_META[w].hint}
      endContent={end}
    />
  );

  return (
    <div ref={area}>
    <VStack gap={6} as="section" aria-labelledby="arrange-h">
      <VStack gap={1}>
        <Heading level={1} type="display-3" id="arrange-h" ref={heading} tabIndex={-1}>Arrange Today</Heading>
        <Text color="secondary" textWrap="pretty">Drag the cards into the order you check them. Only you see this, and only on this device.</Text>
      </VStack>

      <VStack gap={3}>
        <SectionHeader title="On Today" />
        {shown.length === 0 ? (
          <Card variant="muted"><EmptyState isCompact title="Today is empty" description="Add a card from the list below." /></Card>
        ) : (
          <Card padding={0}>
            <List hasDividers reorderable={reorderable} animatedLayout={animatedLayout} aria-label="On Today, in order">
              {shown.map((w) => row(w, (
                <IconButton
                  label={`Remove ${WIDGET_META[w].label}`}
                  variant="ghost"
                  size="md"
                  icon={<Icon icon={glyph("minus")} />}
                  onClick={() => { onChange(hideWidget(layout, w)); haptic("tap"); }}
                />
              )))}
            </List>
          </Card>
        )}
      </VStack>

      {off.length > 0 && (
        <VStack gap={3}>
          <SectionHeader title="More cards" />
          <Card padding={0} variant="muted">
            <List hasDividers animatedLayout={animatedLayout} aria-label="Not on Today">
              {off.map((w) => row(w, (
                <IconButton
                  label={`Add ${WIDGET_META[w].label}`}
                  variant="secondary"
                  size="md"
                  icon={<Icon icon={glyph("plus")} />}
                  onClick={() => { onChange(showWidget(layout, w)); haptic("tap"); }}
                />
              )))}
            </List>
          </Card>
        </VStack>
      )}
      {unavailable.length > 0 && (
        <Text type="supporting" color="secondary">Switched off in Settings: {unavailable.map((w) => WIDGET_META[w].label).join(", ")}.</Text>
      )}

      <HStack gap={2} wrap="wrap">
        <Button variant="primary" size="lg" label="Done" onClick={() => { haptic("success"); onDone(); }} />
        {!isDefault && <Button variant="ghost" size="lg" label="Use the suggested order" onClick={() => { onReset(); haptic("tap"); }} />}
      </HStack>
    </VStack>
    </div>
  );
}
