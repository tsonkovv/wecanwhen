"use client";
/**
 * One way to reach what you can do with a thing (WCW-093): hold it, or tap its
 * quiet three-dot button, and the same short menu opens. Rows stay clean (no row
 * of trash and download icons), the swipe gestures stay, and every action still
 * has a visible home: the three-dot button, the row's checkbox or tapping the row.
 *
 * - `HoldMenu` wraps a group (a List, a stack of cards). Press and hold any
 *   element in it marked with `holdKey(id)` and the menu opens at your finger;
 *   right-click or Shift+F10 opens it with a mouse or keyboard. Astryx's
 *   ContextMenu does the hard parts: the iOS callout and text selection, a
 *   finger that moves (scroll or swipe) cancels the hold.
 * - `MoreButton` is the three-dot button for the same actions.
 * - Build both from one `ItemAction[]`, so a hold and a tap offer the same things.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ContextMenu } from "@astryxdesign/core/ContextMenu";
import { MoreMenu } from "@astryxdesign/core/MoreMenu";
import { Icon } from "@astryxdesign/core/Icon";
import type { DropdownMenuOption } from "@astryxdesign/core/DropdownMenu";
import { glyph } from "./glyph";
import type { IconName as GlyphName } from "@/components/Icon";
import { haptic } from "@/lib/prefs";
import "./item-menu.css";

export type ItemAction = {
  id: string;
  label: string;
  icon?: GlyphName;
  onSelect: () => void;
  /** Deletes or removes: shown last, in the destructive colour, after a divider. */
  isDestructive?: boolean;
};

const KEY = "data-hold-key";
/** Spread on an item (a ListItem, a Card) inside a HoldMenu to make it holdable. */
export const holdKey = (id: string) => ({ [KEY]: id });

function toOptions(actions: ItemAction[]): DropdownMenuOption[] {
  const calm = actions.filter((a) => !a.isDestructive);
  const loud = actions.filter((a) => a.isDestructive);
  const row = (a: ItemAction): DropdownMenuOption => ({
    id: a.id,
    label: a.label,
    icon: a.icon ? <Icon icon={glyph(a.icon)} /> : undefined,
    variant: a.isDestructive ? "destructive" : undefined,
    onClick: a.onSelect,
  });
  return [...calm.map(row), ...(calm.length && loud.length ? [{ type: "divider" as const }] : []), ...loud.map(row)];
}

/** The quiet three-dot button: the visible, tappable home of an item's menu. */
export function MoreButton({ actions, label }: { actions: ItemAction[]; label: string }) {
  if (actions.length === 0) return null;
  return (
    <MoreMenu
      label={label}
      size="lg"
      variant="ghost"
      alignment="end"
      items={toOptions(actions)}
      onOpenChange={(open) => { if (open) haptic("select"); }}
    />
  );
}

/** How long a still finger waits before the item starts to sink under it. */
const SINK_AFTER_MS = 140;

/**
 * The item sinks a little under a still finger, slowly, because the person is
 * deciding; it comes back fast when they let go, move or the menu opens. Web
 * Animations on the `scale` property only: the row's own transitions and the
 * swipe's transform stay untouched, and a change of mind turns it around from
 * where it is. Reduced motion: no sink, the menu just opens.
 */
function press(el: HTMLElement, down: boolean) {
  if (typeof el.animate !== "function") return;
  if (down && (matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduced")) return;
  const from = getComputedStyle(el).scale;
  el.getAnimations().forEach((a) => { if (a.id === "hold") a.cancel(); });
  const to = down ? "0.975" : "1";
  if (!down && (from === "none" || from === "1")) return;
  el.animate([{ scale: from === "none" ? "1" : from }, { scale: to }], {
    id: "hold",
    duration: down ? 360 : 200,
    easing: down ? "cubic-bezier(0.25, 0.1, 0.25, 1)" : "cubic-bezier(0.23, 1, 0.32, 1)",
    fill: down ? "forwards" : "none",
  });
}

/**
 * Press and hold an item in this group for its menu. `actionsFor(id)` answers
 * with what that item offers; an item that offers nothing keeps the browser's
 * own long press.
 */
export function HoldMenu({ children, actionsFor, label }: { children: ReactNode; actionsFor: (id: string) => ItemAction[]; label: (id: string) => string }) {
  const [current, setCurrent] = useState<string | null>(null);
  const row = useRef<HTMLElement | null>(null);
  const sink = useRef<number | undefined>(undefined);
  const start = useRef<{ x: number; y: number } | null>(null);
  const touching = useRef(false);
  const heldOpenAt = useRef(0);
  const actions = current ? actionsFor(current) : [];

  const unsink = useCallback(() => {
    window.clearTimeout(sink.current);
    if (row.current?.hasAttribute("data-holding")) { row.current.removeAttribute("data-holding"); press(row.current, false); }
  }, []);
  useEffect(() => unsink, [unsink]);

  // Which item is under the finger or pointer, before the hold or right-click
  // reaches the menu (pointerdown comes first, and React commits it at once).
  const onPointerDownCapture = (e: React.PointerEvent) => {
    const el = (e.target as Element).closest<HTMLElement>(`[${KEY}]`);
    if (!el || !e.currentTarget.contains(el)) { setCurrent(null); row.current = null; return; }
    row.current = el;
    setCurrent(el.getAttribute(KEY));
    if (e.pointerType === "mouse") return;
    // A finger that stays put: the item sinks a touch, so the hold reads as
    // deliberate before the menu opens. Any movement (scroll, swipe) undoes it.
    touching.current = true;
    start.current = { x: e.clientX, y: e.clientY };
    window.clearTimeout(sink.current);
    sink.current = window.setTimeout(() => { el.setAttribute("data-holding", ""); press(el, true); }, SINK_AFTER_MS);
  };
  const onPointerMoveCapture = (e: React.PointerEvent) => {
    if (!start.current) return;
    if (Math.abs(e.clientX - start.current.x) > 8 || Math.abs(e.clientY - start.current.y) > 8) { start.current = null; unsink(); }
  };
  const lift = () => { start.current = null; touching.current = false; unsink(); };

  const onOpenChange = (open: boolean) => {
    const el = row.current;
    if (open) {
      if (touching.current) { heldOpenAt.current = Date.now(); haptic("select"); }
      unsink();
      el?.setAttribute("data-menu-open", "");
    } else {
      el?.removeAttribute("data-menu-open");
    }
  };

  // The lift that ends a hold must not also tap the item (open it, tick its box).
  const onClickCapture = (e: React.MouseEvent) => {
    if (Date.now() - heldOpenAt.current < 900) { e.preventDefault(); e.stopPropagation(); heldOpenAt.current = 0; }
  };

  return (
    <ContextMenu
      label={current ? label(current) : "Actions"}
      isDisabled={actions.length === 0}
      items={toOptions(actions)}
      menuWidth="200px"
      size="lg"
      onOpenChange={onOpenChange}
      onPointerDownCapture={onPointerDownCapture}
      onPointerMoveCapture={onPointerMoveCapture}
      onPointerUpCapture={lift}
      onPointerCancelCapture={lift}
      onClickCapture={onClickCapture}
    >
      {children}
    </ContextMenu>
  );
}
