"use client";
/**
 * Where a split bill opens as a receipt (WCW-228), a plan as its invitation (WCW-256), an invite to a space
 * (WCW-257), a poll's vote link (WCW-259) and a week as a picture (WCW-262), to share. It stands in the app's layout, so the message after adding a cost or moving a plan can open
 * them too. Their code loads the first time it is wanted; with no connection by then it says so, and the next tap
 * tries again.
 */
import { useEffect, useRef, useState, type ComponentType } from "react";
import { LEAVING_MS } from "@/components/ui/Sheet";
import { showToast } from "@/components/ui/toast";
import { tr } from "@/lib/i18n";
import { connectCards, type CardOf } from "@/lib/shareCards";

export interface CardSheetProps<Of extends CardOf> { of: Of; isOpen: boolean; onClose: () => void }

const sheetFor = (of: CardOf): Promise<ComponentType<CardSheetProps<never>>> =>
  "planId" in of ? import("./PlanCardSheet").then((m) => m.PlanCardSheet)
    : "week" in of ? import("./WeekCardSheet").then((m) => m.WeekCardSheet)
    : "pollId" in of ? import("./VoteSheet").then((m) => m.VoteSheet)
    : "memberId" in of ? import("./InviteSheet").then((m) => m.InviteSheet)
    : import("./costs/ReceiptSheet").then((m) => m.ReceiptSheet);

export function ShareCards() {
  const [card, setCard] = useState<{ of: CardOf; id: string; Sheet: ComponentType<CardSheetProps<never>> } | null>(null);
  const [isOpen, setOpen] = useState(false);
  const after = useRef<(() => void) | undefined>(undefined), opened = useRef(0), from = useRef<Element | null>(null);
  useEffect(() => {
    connectCards((of, then) => {
      from.current = document.activeElement;
      sheetFor(of).then(
        (Sheet) => {
          after.current = then;
          // A week starts afresh every time: whose it is, which one, and no plan's name on it from the last time.
          setCard({ of, Sheet, id: "week" in of ? `week ${++opened.current}` : JSON.stringify(of) });
          setOpen(true);
        },
        () => { showToast({ body: "memberId" in of ? tr("Couldn’t create an invite link. Check your connection.") : tr("Couldn’t make the picture on this device.") }); then?.(); },
      );
    });
    return () => connectCards(null);
  }, []);
  const close = () => {
    setOpen(false);
    // A sheet that made room for another one ("Whose week?") takes the way back with it: the keyboard carries on where it was opened.
    const back = from.current;
    if (isOpen) setTimeout(() => { if (document.activeElement === document.body && back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true }); }, LEAVING_MS);
    after.current?.();
    after.current = undefined;
  };
  return card && <card.Sheet key={card.id} of={card.of as never} isOpen={isOpen} onClose={close} />;
}
