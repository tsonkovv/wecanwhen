"use client";
/**
 * One way to reach what you can do with a thing (WCW-093): hold it, or tap its
 * quiet three-dot button, and the same short menu opens. Rows stay clean (no row
 * of trash and download icons), the swipe gestures stay, and every action still
 * has a visible home: the three-dot button, the row's checkbox or tapping the row.
 *
 * - `HoldMenu` wraps a group (a List, a stack of cards). Press and hold any
 *   element in it marked with `holdKey(id)` and its menu (Astryx DropdownMenu)
 *   hangs off that item; right-click, the Menu key or Shift+F10 open it with a
 *   mouse or keyboard. A finger that moves (scroll or swipe) cancels the hold.
 * - While a menu is open the rest of the screen dims and the item stays bright.
 * - `MoreButton` is the three-dot button for the same actions.
 * - Build both from one `ItemAction[]`, so a hold and a tap offer the same things.
 * - `swipeFor` turns the same actions into the row's swipe (WCW-101), one rule
 *   on every list: right to left deletes (with Undo), left to right edits.
 */
import { tr } from "@/lib/i18n";
import { createSwipe, type Swipe, type SwipeAction } from "@astryxdesign/core/Swipe";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { DropdownMenu } from "@astryxdesign/core/DropdownMenu";
import { MoreMenu } from "@astryxdesign/core/MoreMenu";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Icon } from "@astryxdesign/core/Icon";
import type { DropdownMenuOption } from "@astryxdesign/core/DropdownMenu";
import { glyph } from "./glyph";
import type { IconName as GlyphName } from "@/components/Icon";
import { haptic } from "@/lib/prefs";
import { tipDone } from "@/lib/tips";
import "./item-menu.css";

export type ItemAction = {
  id: string;
  label: string;
  icon?: GlyphName;
  onSelect: () => void;
  /** Deletes or removes: shown last, in the destructive colour, after a divider. */
  isDestructive?: boolean;
  /** The word on its swipe button, when the menu label is too long for one ("Delete cost" → "Delete"). */
  short?: string;
  /** It asks first (a confirm dialog), so a swipe must not slide the row away. */
  confirms?: boolean;
};

/** The attribute that marks an item's row; `holdKey` sets it. */
export const HOLD_KEY = "data-hold-key";
/** Spread on an item (a ListItem, a Card) inside a HoldMenu to make it holdable. */
export const holdKey = (id: string) => ({ [HOLD_KEY]: id });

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

/**
 * While a menu is open the rest of the screen dims (theme scrim token) and the
 * item it is about stays bright through a hole, like an iOS context menu: the
 * eye lands on the item and its menu, not on half-covered rows around them.
 * The menu itself sits in the top layer above this. A tap on the dim closes it.
 */
function useSpotlight() {
  const [shown, setShown] = useState<HTMLElement | null>(null);
  const [closing, setClosing] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const light = useCallback((el: HTMLElement | null) => {
    window.clearTimeout(timer.current);
    if (el) { setShown(el); setClosing(false); return; }
    // Fade out, then let go of the item.
    setClosing(true);
    timer.current = window.setTimeout(() => { setShown(null); setClosing(false); }, 160);
  }, []);
  return [shown ? <Spotlight key="spot" target={shown} closing={closing} /> : null, light] as const;
}

/**
 * An item's box where it rests: a row opened from its swipe is still sliding
 * home, so take its slide (translate) back out of the measured box.
 */
function restBox(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  const t = getComputedStyle(el).transform;
  const dx = t && t !== "none" ? new DOMMatrixReadOnly(t).m41 : 0;
  return dx ? new DOMRect(r.left - dx, r.top, r.width, r.height) : r;
}

function Spotlight({ target, closing }: { target: HTMLElement; closing: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Written straight to the element: it follows the item on scroll without re-rendering.
    const cut = () => {
      const el = ref.current;
      if (!el) return;
      const r = restBox(target);
      const w = window.innerWidth, h = window.innerHeight;
      // Round the hole like what you see: the item's own corners, or the
      // corners of the card it sits flush against (first or last row).
      const own = parseFloat(getComputedStyle(target).borderTopLeftRadius) || 0;
      // A card (a note) has its own corners; a square row borrows its card's.
      let card: HTMLElement | null = own ? null : target.parentElement;
      for (let i = 0; card && i < 5 && !(parseFloat(getComputedStyle(card).borderTopLeftRadius) > 0); i++) card = card.parentElement;
      const c = card ? card.getBoundingClientRect() : null;
      const cr = card ? parseFloat(getComputedStyle(card).borderTopLeftRadius) || 0 : 0;
      const half = r.height / 2;
      const top = Math.min(half, Math.max(own, c && Math.abs(c.top - r.top) < 2 ? cr : 0));
      const bot = Math.min(half, Math.max(own, c && Math.abs(c.bottom - r.bottom) < 2 ? cr : 0));
      const { top: y, bottom: y2 } = r;
      // A list row reads as the card's full width, even where its box is inset.
      const spans = c && r.left - c.left < 24 && c.right - r.right < 24;
      const x = spans ? c.left : r.left, x2 = spans ? c.right : r.right;
      const arc = (rad: number, ex: number, ey: number) => (rad ? `A${rad} ${rad} 0 0 1 ${ex} ${ey}` : `L${ex} ${ey}`);
      const hole = `M${x + top} ${y}H${x2 - top}${arc(top, x2, y + top)}V${y2 - bot}${arc(bot, x2 - bot, y2)}H${x + bot}${arc(bot, x, y2 - bot)}V${y + top}${arc(top, x + top, y)}Z`;
      el.style.clipPath = `path(evenodd, "M0 0H${w}V${h}H0Z ${hole}")`;
    };
    cut();
    window.addEventListener("scroll", cut, { passive: true, capture: true });
    window.addEventListener("resize", cut);
    return () => { window.removeEventListener("scroll", cut, { capture: true }); window.removeEventListener("resize", cut); };
  }, [target]);
  if (typeof document === "undefined") return null;
  return createPortal(<div ref={ref} className="item-spotlight" data-closing={closing ? "" : undefined} aria-hidden />, document.body);
}

const OPEN = "item-menu-open";
/**
 * Opens an item's hold menu from code (its swipe's More). The row's own box
 * never moves in a swipe (only its content slides), so the menu can hang off it
 * at once while the content springs home.
 */
function openItemMenu(id: string) {
  document.querySelector<HTMLElement>(`[${HOLD_KEY}="${CSS.escape(id)}"]`)?.dispatchEvent(new CustomEvent(OPEN, { bubbles: true }));
}

const swipeIcon = (a: ItemAction) => (a.icon ? <Icon icon={glyph(a.icon)} /> : undefined);
const firstWord = (label: string) => label.split(" ")[0];

/**
 * One swipe rule for every row (Plamen, 2026-12-15), built from the row's menu:
 * - right to left: its delete, with Undo (a row that asks first springs back);
 * - left to right: Edit, and More for the rest of the menu. With Edit alone a
 *   long swipe opens it; with nothing to edit the one other verb shows instead.
 * Every verb keeps its other homes: the hold menu and the three-dot button.
 */
export function swipeFor(id: string, actions: ItemAction[]): Swipe<string> | undefined {
  const edit = actions.find((a) => a.id === "edit");
  const loud = actions.find((a) => a.isDestructive);
  const rest = actions.filter((a) => a !== edit && !a.isDestructive);
  type Entry = SwipeAction<string>;
  const leading: Entry[] = [];
  if (rest.length > 1 || (edit && rest.length === 1)) leading.push({ id: "more", label: tr("More"), icon: <Icon icon="moreHorizontal" />, variant: "neutral", onActivate: () => { haptic("select"); openItemMenu(id); } });
  else if (rest.length === 1) leading.push({ id: rest[0].id, label: rest[0].short ?? rest[0].label, icon: swipeIcon(rest[0]), variant: "neutral", onActivate: () => { haptic("select"); rest[0].onSelect(); } });
  // Outermost last: Edit sits at the edge the finger pulls from.
  if (edit) leading.push({ id: "edit", label: edit.short ?? tr("Edit"), icon: swipeIcon(edit), variant: "accent", onActivate: () => { haptic("select"); edit.onSelect(); } });
  const trailing: Entry[] = loud ? [{ id: loud.id, label: loud.short ?? firstWord(loud.label), icon: swipeIcon(loud), variant: "destructive", hasRemoval: !loud.confirms, onActivate: () => { haptic("tap"); loud.onSelect(); } }] : [];
  if (!leading.length && !trailing.length) return undefined;
  // A swipe that reaches a verb is the "Swipe a row" tip done (WCW-106).
  const tried = (e: Entry): Entry => ({ ...e, onActivate: (ev) => { tipDone("swipe"); e.onActivate(ev); } });
  return createSwipe({ leading: leading.map(tried), trailing: trailing.map(tried) });
}

/** The item a three-dot button belongs to: its row, note or card. */
const ownerOf = (el: Element | null) => el?.closest<HTMLElement>(`[${HOLD_KEY}], li, .ic-paper`) ?? null;

/** Inside a HoldMenu: opens the group's menu for an item, hung off that item. */
const HoldContext = createContext<((el: HTMLElement, byPointer: boolean) => void) | null>(null);

/**
 * The quiet three-dot button: the visible, tappable home of an item's menu.
 * Inside a HoldMenu it opens the very menu a hold opens, hung off the item (so
 * it never lands on the next row); elsewhere it is Astryx's MoreMenu.
 */
export function MoreButton({ actions, label }: { actions: ItemAction[]; label: string }) {
  const at = useRef<HTMLSpanElement>(null);
  const [spot, light] = useSpotlight();
  const openInGroup = useContext(HoldContext);
  if (actions.length === 0) return null;
  if (openInGroup) {
    return (
      <span ref={at} className="item-more">
        <IconButton
          label={label}
          variant="ghost"
          size="lg"
          icon={<Icon icon="moreHorizontal" color="secondary" />}
          onClick={(e) => { const owner = at.current?.closest<HTMLElement>(`[${HOLD_KEY}]`); if (owner) { haptic("select"); openInGroup(owner, e.detail > 0); } }}
        />
      </span>
    );
  }
  return (
    <span ref={at} className="item-more">
      <MoreMenu
        label={label}
        size="lg"
        variant="ghost"
        icon={<Icon icon="moreHorizontal" color="secondary" />}
        alignment="end"
        items={toOptions(actions)}
        onOpenChange={(open) => {
          if (open) haptic("select");
          const owner = ownerOf(at.current);
          if (open) owner?.setAttribute("data-menu-open", ""); else owner?.removeAttribute("data-menu-open");
          light(open ? owner : null);
        }}
      />
      {spot}
    </span>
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

/** How long a still finger holds before the menu opens (the platform's long press). */
const HOLD_MS = 480;
/** Movement past this, either axis, is a scroll or a swipe, not a hold. */
const SLOP_PX = 8;

/**
 * Press and hold an item in this group for its menu. `actionsFor(id)` answers
 * with what that item offers; an item that offers nothing keeps the browser's
 * own long press. The menu hangs off the item itself (below it, or above when
 * there's no room), never over it, so the item you held stays in view.
 * Right-click, the Menu key and Shift+F10 open it too.
 */
export function HoldMenu({ children, actionsFor, label, noteFor }: {
  children: ReactNode; actionsFor: (id: string) => ItemAction[]; label: (id: string) => string;
  /** A quiet line above the menu's rows, about the item (WCW-103: "Added by Ana · Bought by you"). */
  noteFor?: (id: string) => string | undefined;
}) {
  const [current, setCurrent] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [box, setBox] = useState({ top: 0, left: 0, width: 0, height: 0 });
  const [spot, light] = useSpotlight();
  const area = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLElement | null>(null);
  const sink = useRef<number | undefined>(undefined);
  const hold = useRef<number | undefined>(undefined);
  const start = useRef<{ x: number; y: number } | null>(null);
  const heldOpenAt = useRef(0);
  // From the moment a hold opens the menu until just after the finger lifts:
  // that lift belongs to the hold, it is not a press outside the menu.
  const holding = useRef(false);
  // The finger that is holding, while it is down.
  const finger = useRef<number | null>(null);
  const unquiet = useRef<(() => void) | null>(null);
  const actions = current ? actionsFor(current) : [];

  const unsink = useCallback(() => {
    window.clearTimeout(sink.current);
    window.clearTimeout(hold.current);
    if (row.current?.hasAttribute("data-holding")) { row.current.removeAttribute("data-holding"); press(row.current, false); }
  }, []);
  useEffect(() => unsink, [unsink]);

  const openFor = (el: HTMLElement, byFinger: boolean, byPointer = byFinger) => {
    const id = el.getAttribute(HOLD_KEY);
    const base = area.current?.getBoundingClientRect();
    if (!id || !base || actionsFor(id).length === 0) return;
    const r = restBox(el);
    row.current = el;
    setBox({ top: r.top - base.top, left: r.left - base.left, width: r.width, height: r.height });
    setCurrent(id);
    unsink();
    if (byFinger) { heldOpenAt.current = Date.now(); haptic("select"); }
    el.setAttribute("data-menu-open", "");
    light(el);
    setIsOpen(true);
    if (byPointer) {
      // The menu puts focus on its first row, as for a keyboard. Until a key is
      // pressed, hand focus to the menu itself: arrows still work from there.
      const quiet = (e: FocusEvent) => {
        const t = e.target as HTMLElement;
        const m = t.getAttribute?.("role") === "menuitem" ? t.closest<HTMLElement>("[role=menu]") : null;
        if (m) { if (!m.hasAttribute("tabindex")) m.tabIndex = -1; m.focus({ preventScroll: true }); }
      };
      const stop = () => { document.removeEventListener("focusin", quiet); document.removeEventListener("keydown", stop, true); };
      document.addEventListener("focusin", quiet);
      document.addEventListener("keydown", stop, true);
      unquiet.current = stop;
    }
  };
  const close = () => {
    unquiet.current?.();
    unquiet.current = null;
    row.current?.removeAttribute("data-menu-open");
    light(null);
    setIsOpen(false);
  };
  const itemAt = (t: EventTarget | null) => {
    const el = (t as Element | null)?.closest?.<HTMLElement>(`[${HOLD_KEY}]`);
    return el && area.current?.contains(el) ? el : null;
  };

  // A swipe's More: the same menu, hung off the row. Re-subscribed each render
  // so it always calls the current openFor.
  useEffect(() => {
    const a = area.current;
    if (!a) return;
    const on = (e: Event) => { const el = itemAt(e.target); if (el) { e.stopPropagation(); openFor(el, false, true); } };
    a.addEventListener(OPEN, on);
    return () => a.removeEventListener(OPEN, on);
  });

  // A finger that stays put: the item sinks a touch so the hold reads as
  // deliberate, then the menu opens. Any movement (scroll, swipe) or lifting
  // early is a tap, a scroll or a swipe instead, exactly as before.
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" || !e.isPrimary) return;
    const el = itemAt(e.target);
    if (!el) return;
    row.current = el;
    finger.current = e.pointerId;
    start.current = { x: e.clientX, y: e.clientY };
    window.clearTimeout(sink.current);
    window.clearTimeout(hold.current);
    sink.current = window.setTimeout(() => { el.setAttribute("data-holding", ""); press(el, true); }, SINK_AFTER_MS);
    hold.current = window.setTimeout(() => { start.current = null; holding.current = true; openFor(el, true); tipDone("hold"); }, HOLD_MS);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!start.current) return;
    if (Math.abs(e.clientX - start.current.x) > SLOP_PX || Math.abs(e.clientY - start.current.y) > SLOP_PX) { start.current = null; unsink(); }
  };
  const lift = () => {
    finger.current = null;
    if (start.current) { start.current = null; unsink(); }
    if (holding.current) window.setTimeout(() => { holding.current = false; }, 80);
  };
  // The finger that opened the menu goes on inside it (WCW-219). Left with the item, its lift is
  // a press outside the menu to the browser: it closed the menu and Astryx had to open it again,
  // a blink on every hold. `holding` still catches that where a browser can't hand it over.
  useEffect(() => {
    if (!isOpen) return;
    let frame = 0, tries = 0;
    const handOver = () => {
      if (finger.current === null) return;
      try {
        const menu = area.current?.querySelector<HTMLElement>(":popover-open");
        if (menu) return menu.setPointerCapture(finger.current);
      } catch { return; }
      if (tries++ < 6) frame = requestAnimationFrame(handOver); // the very first menu is still being made
    };
    handOver();
    return () => cancelAnimationFrame(frame);
  }, [isOpen]);
  // Mouse right-click, and Android's own long press (it sends contextmenu).
  const onContextMenu = (e: React.MouseEvent) => {
    const el = itemAt(e.target);
    if (!el || actionsFor(el.getAttribute(HOLD_KEY) ?? "").length === 0) return;
    e.preventDefault();
    if (isOpen && row.current === el) return;
    start.current = null;
    // A right-click or a long press is a pointer: no keyboard ring on the first row.
    openFor(el, e.nativeEvent instanceof PointerEvent ? e.nativeEvent.pointerType === "touch" : false, true);
    tipDone("hold");
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "ContextMenu" && !(e.shiftKey && e.key === "F10")) return;
    const el = itemAt(document.activeElement);
    if (!el) return;
    e.preventDefault();
    openFor(el, false);
  };
  // The lift that ends a hold must not also tap the item (open it, tick its box).
  const onClickCapture = (e: React.MouseEvent) => {
    if (Date.now() - heldOpenAt.current < 900) { e.preventDefault(); e.stopPropagation(); heldOpenAt.current = 0; }
  };

  const note = current && isOpen ? noteFor?.(current) : undefined;
  return (
    <HoldContext value={(el, byPointer) => openFor(el, false, byPointer)}>
    <div
      ref={area}
      className="hold-area"
      onPointerDownCapture={onPointerDown}
      onPointerMoveCapture={onPointerMove}
      onPointerUpCapture={lift}
      onPointerCancelCapture={lift}
      onContextMenu={onContextMenu}
      onKeyDown={onKeyDown}
      onClickCapture={onClickCapture}
    >
      {children}
      <DropdownMenu
        isMenuOpen={isOpen}
        onOpenChange={(o) => { if (!o && !holding.current) close(); }}
        items={toOptions(actions)}
        header={note ? <p className="item-menu-note">{note}</p> : undefined}
        menuWidth="220px"
        placement="below"
        alignment="end"
        renderTrigger={({ ref, id, "aria-haspopup": hasPopup, "aria-expanded": expanded, "aria-controls": controls }) => (
          // The item's own box, for the menu to hang off. Not a control itself:
          // the item, its three-dot button and the keys are the ways in.
          <span ref={ref} id={id} aria-haspopup={hasPopup} aria-expanded={expanded} aria-controls={controls} aria-label={current ? label(current) : undefined} tabIndex={-1} className="hold-anchor" style={box} />
        )}
      />
      {spot}
    </div>
    </HoldContext>
  );
}
