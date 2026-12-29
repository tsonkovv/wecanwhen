"use client";
/**
 * A split bill as a mini receipt to drop in the chat (WCW-228): one cost, or what evens out a
 * whole space. It holds only what everyone in the space already sees, nothing is uploaded, and it
 * never moves money.
 */
import { useCallback, useMemo } from "react";
import { ShareCardSheet, type CardLook } from "@/components/app/ShareCardSheet";
import type { CardSheetProps } from "@/components/app/ShareCards";
import { billAlt, billShareText, type BillPeople } from "@/lib/billText";
import { billOf, evenOutBill, type Bill } from "@/lib/domain/bill";
import { standing } from "@/lib/domain/costs";
import { faceHue } from "@/lib/domain/faceHue";
import { useI18n } from "@/lib/i18n";
import type { ReceiptOf } from "@/lib/shareCards";
import { spaceLabel } from "@/lib/spaceName";
import { ME, memberAvatar, memberName, spaceById, useAppState, type State } from "@/lib/store";

interface Shown { bill: Bill; space: string; people: BillPeople }

function billFor(s: State, of: ReceiptOf): Bill | null {
  if ("costId" in of) {
    const cost = s.expenses.find((e) => e.id === of.costId);
    return cost ? billOf(cost) : null;
  }
  const sp = spaceById(s, of.spaceId);
  const here = <T extends { spaceId: string }>(all: T[]) => all.filter((x) => x.spaceId === of.spaceId);
  return sp ? evenOutBill(spaceLabel(sp), of.currency, standing(of.currency, here(s.expenses), here(s.settlements), ME)?.payments ?? []) : null;
}

function shownFor(s: State, of: ReceiptOf): Shown | null {
  const bill = billFor(s, of);
  const sp = spaceById(s, "costId" in of ? s.expenses.find((e) => e.id === of.costId)?.spaceId ?? "" : of.spaceId);
  if (!bill || !sp) return null;
  const people: BillPeople = {};
  for (const id of new Set([...(bill.paidBy ? [bill.paidBy] : []), ...bill.rows.flatMap((r) => [r.from, r.to])])) {
    people[id] = { id, name: id === ME ? s.profile.name.trim() : memberName(s, id), avatar: memberAvatar(s, id), hue: faceHue(s.spaces, ME, id) };
  }
  return { bill, space: spaceLabel(sp), people };
}

export function ReceiptSheet({ of, isOpen, onClose }: CardSheetProps<ReceiptOf>) {
  const s = useAppState();
  const { tr } = useI18n();
  // Drawn again only when something on it changed, not with every change in the app.
  const now = JSON.stringify(s ? shownFor(s, of) : null);
  const shown = useMemo<Shown | null>(() => JSON.parse(now), [now]);
  const draw = useCallback(async (look: CardLook) => {
    if (!shown) throw new Error("no bill");
    const { billCardFile } = await import("@/lib/billCard");
    return billCardFile({ ...shown, ...look });
  }, [shown]);
  if (!shown) return null;
  return (
    <ShareCardSheet
      isOpen={isOpen}
      onClose={onClose}
      title={tr("Share as a receipt")}
      draw={draw}
      alt={(initialsOnly) => billAlt(shown.bill, shown.people, initialsOnly)}
      text={billShareText(shown.bill)}
      note={tr("Made on this phone. Only what the bill says: what it was for, the amounts and who pays whom. It never moves money.")}
    />
  );
}
