"use client";
/**
 * A short row of buttons that come and go (WCW-219): "Back to today" joins "Paint my days" once
 * you turn the week. The ones that stay slide over to their new place, from wherever they are
 * at that moment, and the new one fades in; the row used to hop aside in one frame. `id` says
 * which buttons are there: only a change of it is looked at, so nothing is measured on other
 * renders. Give it the row itself (an HStack) as its one child.
 */
import { Component, createRef, type ReactNode } from "react";
import { prefersReducedMotion } from "@/lib/prefs";
import { EASE_OUT } from "@/lib/spring";

const GLIDE = "make-room";
type Places = Map<Element, DOMRect>;
type Props = { id: string; children: ReactNode };

export class MakeRoom extends Component<Props> {
  box = createRef<HTMLDivElement>();
  items = () => [...(this.box.current?.firstElementChild?.children ?? [])];

  getSnapshotBeforeUpdate(prev: Props): Places | null {
    return prev.id === this.props.id || prefersReducedMotion() ? null : new Map(this.items().map((el) => [el, el.getBoundingClientRect()]));
  }

  componentDidUpdate(_prev: Props, _state: unknown, was: Places | null) {
    const items = this.items();
    if (!was || typeof items[0]?.animate !== "function") return;
    for (const el of items) for (const a of el.getAnimations()) if (a.id === GLIDE) a.cancel();
    // All read before the first one moves: the browser works the row out once.
    const places = items.map((el) => el.getBoundingClientRect());
    for (const [i, el] of items.entries()) {
      const from = was.get(el), to = places[i];
      if (from && Math.abs(from.left - to.left) < 1 && Math.abs(from.top - to.top) < 1) continue;
      const how = from ? [{ translate: `${from.left - to.left}px ${from.top - to.top}px` }, { translate: "0 0" }] : [{ opacity: 0 }, { opacity: 0, offset: 0.25 }, { opacity: 1 }]; // once the others are out of its way
      el.animate(how, { id: GLIDE, duration: 280, easing: EASE_OUT });
    }
  }

  render() {
    return <div ref={this.box}>{this.props.children}</div>;
  }
}
