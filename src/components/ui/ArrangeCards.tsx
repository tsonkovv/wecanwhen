"use client";
/**
 * Arranging a page of cards (WCW-057 for Today, WCW-227 for Budget), built on Astryx's reorderable
 * List so it moves like every other list in the design system: hold a handle and drag (touch, pen or
 * mouse; the list scrolls near its edges), or activate a handle and use the arrow keys, with
 * announcements and an on-screen Done for taps alone. Cards come off with a tap and go back on from
 * the list below. Every change saves at once on this device; nothing about it is shared with the
 * people in your spaces.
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
import type { IconName } from "@/components/Icon";
import { glyph } from "@/components/ui/glyph";
import { SectionHeader, Tile } from "@/components/ui/kit";
import { hideCard, moveShown, showCard, visibleCards, type CardLayout } from "@/lib/cardLayout";
import { tr } from "@/lib/i18n";
import { haptic } from "@/lib/prefs";

/** One icon and pastel per card: the same tiles the planner uses everywhere. */
export interface CardLook { icon: IconName; hue: "green" | "purple" | "orange" | "blue" | "yellow" | "pink" }

export function ArrangeCards<T extends string>({ title, intro, cards, layout, unavailable = [], on, off, empty, children, onChange, onDone, onReset, isDefault }: {
  title: string;
  intro: string;
  /** `label` and `hint` in English (msg); they are translated here. */
  cards: Record<T, { label: string; hint: string } & CardLook>;
  layout: CardLayout<T>;
  /** Cards whose feature is switched off: listed nowhere. */
  unavailable?: readonly T[];
  /** The list of cards on the page: its heading, and its name for a screen reader. */
  on: { title: string; label: string };
  /** The name of the list of cards taken off. */
  off: string;
  /** With every card taken off. */
  empty: string;
  /** Under the lists. */
  children?: ReactNode;
  onChange: (l: CardLayout<T>) => void;
  onDone: () => void;
  onReset: () => void;
  isDefault: boolean;
}) {
  const shown = visibleCards(layout, unavailable);
  const hidden = layout.order.filter((c) => layout.hidden.includes(c) && !unavailable.includes(c));
  const heading = useRef<HTMLHeadingElement>(null);
  // Rows that come off, go back on or move glide on Astryx's shared motion (still under reduced motion).
  const area = useRef<HTMLDivElement>(null);
  const animatedLayout = useAnimatedLayout({ containerRef: area });
  // Astryx calls the latest onReorder given, so making it each render is fine.
  const reorderable = createReorderable<string>({
    onReorder: ({ key, to }) => {
      onChange(moveShown(layout, shown, shown.indexOf(key as T), to));
      haptic("success");
    },
    handle: { placement: "start", revealBehavior: "always" },
  });

  useEffect(() => { heading.current?.focus(); }, []);

  const row = (c: T, end: ReactNode) => (
    <ListItem
      key={c}
      itemKey={c}
      startContent={<Tile hue={cards[c].hue}><Icon icon={glyph(cards[c].icon)} /></Tile>}
      label={<Text weight="semibold">{tr(cards[c].label)}</Text>}
      description={<Text type="supporting" color="secondary" textWrap="pretty">{tr(cards[c].hint)}</Text>} // a plain string would be cut
      endContent={end}
    />
  );

  return (
    <div ref={area}>
    <VStack gap={6} as="section" aria-labelledby="arrange-h">
      <VStack gap={1}>
        <Heading level={1} type="display-3" id="arrange-h" ref={heading} tabIndex={-1}>{title}</Heading>
        <Text color="secondary" textWrap="pretty">{intro}</Text>
      </VStack>

      <VStack gap={3}>
        <SectionHeader title={on.title} />
        {shown.length === 0 ? (
          <Card variant="muted"><EmptyState isCompact title={empty} description={tr("Add a card from the list below.")} /></Card>
        ) : (
          <Card padding={0}>
            <List hasDividers reorderable={reorderable} animatedLayout={animatedLayout} aria-label={on.label}>
              {shown.map((c) => row(c, (
                <IconButton
                  label={tr("Remove {card}", { card: tr(cards[c].label) })}
                  variant="ghost"
                  size="md"
                  icon={<Icon icon={glyph("minus")} />}
                  onClick={() => { onChange(hideCard(layout, c)); haptic("tap"); }}
                />
              )))}
            </List>
          </Card>
        )}
      </VStack>

      {hidden.length > 0 && (
        <VStack gap={3}>
          <SectionHeader title={tr("More cards")} />
          <Card padding={0} variant="muted">
            <List hasDividers animatedLayout={animatedLayout} aria-label={off}>
              {hidden.map((c) => row(c, (
                <IconButton
                  label={tr("Add {card}", { card: tr(cards[c].label) })}
                  variant="secondary"
                  size="md"
                  icon={<Icon icon={glyph("plus")} />}
                  onClick={() => { onChange(showCard(layout, c)); haptic("tap"); }}
                />
              )))}
            </List>
          </Card>
        </VStack>
      )}
      {children}

      <HStack gap={2} wrap="wrap">
        <Button variant="primary" size="lg" label={tr("Done")} onClick={() => { haptic("success"); onDone(); }} />
        {!isDefault && <Button variant="ghost" size="lg" label={tr("Use the suggested order")} onClick={() => { onReset(); haptic("tap"); }} />}
      </HStack>
    </VStack>
    </div>
  );
}
