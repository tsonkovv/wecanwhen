/**
 * Icons that do what they say (WCW-220). Let go of a button and its icon acts once: the bin lifts
 * its lid, the calendar ticks itself, the arrow drops into the tray. It says which thing you set
 * off, in the moment before the screen answers.
 *
 * Once, short (about a third of a second), from rest to rest and never past it: no bounce (founder
 * rule, WCW-072). A shape that looks the same turned (+, ×, a star) simply turns. Not for keys, not
 * with less motion, and not for the tab bar, which people use a hundred times a day.
 *
 * Icon.tsx marks the parts that move (data-p) and the icon's name (data-i).
 */
type Move = { part?: string; to: Keyframe[]; ms: number; wait?: number };

const EASE = "cubic-bezier(.23, 1, .32, 1)";
/** Out and back: it leaves fast and comes home slowly. */
const there = (transform: string): Keyframe[] => [{ transform: "none", easing: EASE }, { transform, offset: 0.36, easing: "cubic-bezier(.4, 0, .2, 1)" }, { transform: "none" }];
/** Ends where it is drawn, coming from somewhere near. */
const from = (transform: string): Keyframe[] => [{ transform, easing: EASE }, { transform: "none" }];
const turn = (deg: number): Keyframe[] => [{ transform: "rotate(0deg)", easing: EASE }, { transform: `rotate(${deg}deg)` }];
/** A line drawn again from its start (its pathLength is 1). */
const draw: Keyframe[] = [{ strokeDasharray: "1 1.2", strokeDashoffset: 1, easing: EASE }, { strokeDasharray: "1 1.2", strokeDashoffset: 0 }];

export const ACTS: Record<string, readonly Move[]> = {
  plus: [{ to: turn(90), ms: 320 }],
  x: [{ to: turn(90), ms: 280 }],
  star: [{ to: turn(72), ms: 420 }],
  sun: [{ to: turn(45), ms: 420 }],
  gear: [{ to: turn(60), ms: 420 }],
  repeat: [{ to: turn(180), ms: 420 }],
  minus: [{ to: there("scaleX(.55)"), ms: 300 }],
  check: [{ part: "t", to: draw, ms: 280 }],
  calendarCheck: [{ part: "t", to: draw, ms: 320 }],
  checkCircle: [{ part: "t", to: draw, ms: 300 }],
  calendar: [{ part: "a", to: there("translateY(1.8px)"), ms: 320 }],
  arrowRight: [{ to: there("translateX(4px)"), ms: 340 }],
  download: [{ part: "a", to: there("translateY(3px)"), ms: 360 }],
  upload: [{ part: "a", to: there("translateY(-3px)"), ms: 360 }],
  share: [{ part: "a", to: there("translateY(-3px)"), ms: 360 }],
  trash: [{ part: "a", to: there("translate(1px, -1.5px) rotate(14deg)"), ms: 380 }],
  pencil: [{ to: [{ transform: "none" }, { transform: "translate(-2px, 1px) rotate(-9deg)", offset: 0.25 }, { transform: "translate(1.5px, 1px) rotate(-3deg)", offset: 0.6 }, { transform: "none" }], ms: 420 }],
  heart: [{ to: there("scale(.8)"), ms: 340 }],
  cart: [{ to: there("translateX(3.5px)"), ms: 380 }],
  car: [{ to: there("translateX(3.5px)"), ms: 380 }],
  plane: [{ to: there("translate(3px, -3px)"), ms: 380 }],
  bell: [{ to: [{ transform: "none" }, { transform: "rotate(13deg)", offset: 0.22 }, { transform: "rotate(-9deg)", offset: 0.5 }, { transform: "rotate(4deg)", offset: 0.76 }, { transform: "none" }], ms: 480 }],
  lock: [{ part: "a", to: from("translateY(-2.5px)"), ms: 320 }],
  link: [{ part: "a", to: from("translate(1.8px, -1.8px)"), ms: 320 }, { part: "b", to: from("translate(-1.8px, 1.8px)"), ms: 320 }],
  sliders: [{ part: "a", to: there("translateX(-5px)"), ms: 420 }, { part: "b", to: there("translateX(5px)"), ms: 420 }],
  camera: [{ part: "a", to: there("scale(.55)"), ms: 320 }],
  clock: [{ part: "a", to: turn(360), ms: 560 }],
  users: [{ part: "b", to: from("translateX(3px)"), ms: 340 }],
  poll: [{ part: "a", to: from("scaleY(.25)"), ms: 300 }, { part: "b", to: from("scaleY(.25)"), ms: 300, wait: 40 }, { part: "c", to: from("scaleY(.25)"), ms: 300, wait: 80 }],
  coins: [{ part: "a", to: from("translateY(-3px)"), ms: 340 }],
  undo: [{ to: there("rotate(-32deg)"), ms: 360 }],
  pin: [{ to: from("translateY(-4px)"), ms: 320 }],
};

/** Astryx's own icons carry no name: known by their first line. */
const DRAWN: Record<string, readonly Move[]> = {
  "m15 18-6-6 6-6": [{ to: there("translateX(-3.5px)"), ms: 300 }],
  "m9 18 6-6-6-6": [{ to: there("translateX(3.5px)"), ms: 300 }],
};

const actOf = (svg: SVGElement): readonly Move[] | undefined =>
  svg.dataset.i ? ACTS[svg.dataset.i] : DRAWN[svg.querySelector("path")?.getAttribute("d") ?? ""];

/** What is playing now. Asking an element for its animations would make the browser work out the page first. */
const playing = new WeakMap<Element, Animation>();

/** Plays the act of the first icon in a control. A second tap starts it again from rest. */
export function act(control: Element) {
  const svg = control.querySelector<SVGElement>("svg");
  const moves = svg && actOf(svg);
  if (!moves) return;
  for (const { part, to, ms, wait = 0 } of moves) {
    const el = part ? svg.querySelector(`[data-p="${part}"]`) : svg;
    if (!el || typeof el.animate !== "function") continue;
    playing.get(el)?.cancel();
    playing.set(el, el.animate(to, { id: "act", duration: ms, delay: wait, fill: "backwards" }));
  }
}
