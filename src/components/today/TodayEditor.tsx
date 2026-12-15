"use client";
/**
 * Arrange Today (WCW-057). Grab a card by its handle and drag it up or down
 * (touch, pen or mouse), or focus the handle and use the arrow keys. Cards come
 * off with a tap and go back on from the list below. Every change saves at once
 * on this device; nothing about it is shared with the people in your spaces.
 */
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { haptic } from "@/lib/prefs";
import { dropIndex, hideWidget, moveShown, showWidget, visibleWidgets, WIDGET_META, type TodayLayout, type Widget } from "@/lib/todayLayout";

interface Drag { from: number; to: number; startY: number; startScroll: number; dy: number; size: number; centres: number[]; pointer: number }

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
  const rows = useRef<(HTMLLIElement | null)[]>([]);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [say, setSay] = useState("");
  const focusAfter = useRef<Widget | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    if (!focusAfter.current) return;
    document.querySelector<HTMLButtonElement>(`[data-grip="${focusAfter.current}"]`)?.focus();
    focusAfter.current = null;
  });

  const announce = (w: Widget, to: number) => setSay(`${WIDGET_META[w].label}, position ${to + 1} of ${shown.length}`);

  const start = (i: number) => (e: RPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rects = rows.current.slice(0, shown.length).map((r) => r!.getBoundingClientRect());
    const gap = rects.length > 1 ? rects[1].top - rects[0].bottom : 8;
    setDrag({ from: i, to: i, startY: e.clientY, startScroll: window.scrollY, dy: 0, size: rects[i].height + gap, centres: rects.map((r) => r.top + r.height / 2), pointer: e.pointerId });
    haptic("tap");
  };
  const move = (e: RPointerEvent<HTMLButtonElement>) => {
    if (!drag || e.pointerId !== drag.pointer) return;
    // Near the top or bottom edge the page scrolls along, so a card can travel the whole list.
    const edge = 72;
    const bottom = window.innerHeight - edge - 80; // above the tab bar
    if (e.clientY > bottom) window.scrollBy(0, Math.min(14, (e.clientY - bottom) / 3));
    else if (e.clientY < edge) window.scrollBy(0, -Math.min(14, (edge - e.clientY) / 3));
    const dy = e.clientY - drag.startY + (window.scrollY - drag.startScroll);
    const to = dropIndex(drag.centres, drag.from, drag.centres[drag.from] + dy);
    if (to !== drag.to) haptic("tap");
    setDrag({ ...drag, dy, to });
  };
  const end = (e: RPointerEvent<HTMLButtonElement>) => {
    if (!drag || e.pointerId !== drag.pointer) return;
    const { from, to } = drag;
    setDrag(null);
    if (from !== to) {
      onChange(moveShown(layout, shown, from, to));
      announce(shown[from], to);
      haptic("success");
    }
  };

  const keys = (i: number) => (e: KeyboardEvent<HTMLButtonElement>) => {
    const to = e.key === "ArrowUp" ? i - 1 : e.key === "ArrowDown" ? i + 1 : e.key === "Home" ? 0 : e.key === "End" ? shown.length - 1 : null;
    if (to === null) return;
    e.preventDefault();
    if (to < 0 || to >= shown.length || to === i) return;
    focusAfter.current = shown[i];
    onChange(moveShown(layout, shown, i, to));
    announce(shown[i], to);
    haptic("tap");
  };

  const offset = (i: number) => {
    if (!drag) return undefined;
    const { from, to, dy, size } = drag;
    if (i === from) return `translateY(${dy}px)`;
    if (from < to && i > from && i <= to) return `translateY(${-size}px)`;
    if (to < from && i >= to && i < from) return `translateY(${size}px)`;
    return undefined;
  };

  return (
    <VStack gap={5} as="section" aria-labelledby="arrange-h" className="today-editor">
      <VStack gap={1}>
        <Heading level={1} type="display-3" id="arrange-h" ref={heading} tabIndex={-1}>Arrange Today</Heading>
        <Text color="secondary" textWrap="pretty">Drag the cards into the order you check them. Only you see this, and only on this device.</Text>
      </VStack>

      {shown.length === 0 ? (
        <div className="arrange-empty"><Text color="secondary">Today is empty. Add a card from the list below.</Text></div>
      ) : (
        <ol className="arrange-list" aria-label="On Today, in order">
          {shown.map((w, i) => (
            <li
              key={w}
              ref={(el) => { rows.current[i] = el; }}
              className={`arrange-row${drag?.from === i ? " is-lifted" : ""}${drag && drag.from !== i ? " is-shifting" : ""}`}
              style={{ transform: offset(i) }}
            >
              <button
                type="button"
                className="arrange-grip"
                data-grip={w}
                aria-label={`Move ${WIDGET_META[w].label}`}
                aria-describedby="arrange-help"
                onPointerDown={start(i)}
                onPointerMove={move}
                onPointerUp={end}
                onPointerCancel={end}
                onKeyDown={keys(i)}
              >
                <Icon icon={glyph("grip")} />
              </button>
              <span className="arrange-text">
                <span className="arrange-label">{WIDGET_META[w].label}</span>
                <span className="arrange-hint">{WIDGET_META[w].hint}</span>
              </span>
              <IconButton
                label={`Remove ${WIDGET_META[w].label}`}
                variant="ghost"
                size="md"
                icon={<Icon icon={glyph("minus")} />}
                onClick={() => { onChange(hideWidget(layout, w)); haptic("tap"); setSay(`${WIDGET_META[w].label} removed`); }}
              />
            </li>
          ))}
        </ol>
      )}
      <p id="arrange-help" className="sr-only">Arrow keys move the card up or down.</p>
      <p className="sr-only" aria-live="polite">{say}</p>

      {off.length > 0 && (
        <VStack gap={2}>
          <Text type="label" color="secondary">More cards</Text>
          <ul className="arrange-list arrange-off" aria-label="Not on Today">
            {off.map((w) => (
              <li key={w} className="arrange-row">
                <span className="arrange-text">
                  <span className="arrange-label">{WIDGET_META[w].label}</span>
                  <span className="arrange-hint">{WIDGET_META[w].hint}</span>
                </span>
                <IconButton
                  label={`Add ${WIDGET_META[w].label}`}
                  variant="secondary"
                  size="md"
                  icon={<Icon icon={glyph("plus")} />}
                  onClick={() => { onChange(showWidget(layout, w)); haptic("tap"); setSay(`${WIDGET_META[w].label} added at the bottom`); }}
                />
              </li>
            ))}
          </ul>
        </VStack>
      )}
      {unavailable.length > 0 && (
        <Text type="supporting" color="secondary">Switched off in Settings: {unavailable.map((w) => WIDGET_META[w].label).join(", ")}.</Text>
      )}

      <HStack gap={2} wrap="wrap" className="arrange-actions">
        <Button variant="primary" size="lg" label="Done" onClick={() => { haptic("success"); onDone(); }} />
        {!isDefault && <Button variant="ghost" size="lg" label="Use the suggested order" onClick={() => { onReset(); haptic("tap"); setSay("Suggested order restored"); }} />}
      </HStack>
    </VStack>
  );
}
