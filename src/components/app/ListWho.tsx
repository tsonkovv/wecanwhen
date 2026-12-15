"use client";
/**
 * Who did what on a shared grocery list (WCW-102): the quiet line under an item,
 * the line at the top of its hold menu, and the list's short history sheet.
 * Words live here in one place so the languages work can pick them up.
 */
import { useMemo } from "react";
import { BottomSheet } from "@astryxdesign/core/BottomSheet";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { List, ListItem } from "@astryxdesign/core/List";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { FORMER_MEMBER, ME, spaceById, type ShopItem, type State } from "@/lib/store";
import { historyFor, lastTouch, listTitles, VERB, type HistoryLine } from "@/lib/domain/activity";
import { addDays, fmtDayShort, fmtTime, isoFromMs, todayISO } from "@/lib/dates";
import { haptic } from "@/lib/prefs";

/** A shared space: more than one person, so "who" means something. */
export const isShared = (s: State, spaceId: string) => (spaceById(s, spaceId)?.members.length ?? 0) > 1;

/**
 * A person as the list names them: "You" for this account, their name in that space,
 * "Someone" for a member without a name (never an email part), "Former member" once gone.
 */
export function who(s: State, spaceId: string, id: string): string {
  if (id === ME) return "You";
  const m = spaceById(s, spaceId)?.members.find((x) => x.id === id);
  if (!m) return FORMER_MEMBER;
  return m.name.trim() || "Someone";
}

/** "18:10" today, "Yesterday 18:10", "Mon 14 Dec" before that. */
export function whenShort(at: number): string {
  const day = isoFromMs(at);
  if (day === todayISO()) return fmtTime(at);
  if (day === addDays(todayISO(), -1)) return `Yesterday ${fmtTime(at)}`;
  return fmtDayShort(at);
}

const ROW_VERB = { added: "Added", bought: "Bought", edited: "Changed" } as const;

/**
 * The quiet line under a grocery item: what someone else last did to it ("Bought by Ana · 18:10").
 * Nothing for my own doings (I know what I did), in a one-person space, or for older items.
 */
export function shopTouchLine(s: State, x: ShopItem): string | undefined {
  if (!isShared(s, x.spaceId)) return undefined;
  const t = lastTouch(x);
  if (!t || t.by === ME) return undefined;
  return `${ROW_VERB[t.action]} by ${who(s, x.spaceId, t.by)}${t.at ? ` · ${whenShort(t.at)}` : ""}`;
}

/** Everything known about the item, for the top of its menu: "Added by Ana · Bought by you, 18:10". */
export function shopWhoDetail(s: State, x: ShopItem): string | undefined {
  if (!isShared(s, x.spaceId)) return undefined;
  const by = (id: string) => (id === ME ? "you" : who(s, x.spaceId, id));
  const parts: string[] = [];
  if (x.addedBy) parts.push(`Added by ${by(x.addedBy)}`);
  if (x.editedBy) parts.push(`Changed by ${by(x.editedBy)}${x.editedAt ? `, ${whenShort(x.editedAt)}` : ""}`);
  if (x.done && x.doneBy) parts.push(`Bought by ${by(x.doneBy)}${x.doneAt ? `, ${whenShort(x.doneAt)}` : ""}`);
  return parts.length ? parts.join(" · ") : undefined;
}

/** "Ana bought Bread and Milk". */
export function historySentence(s: State, spaceId: string, l: HistoryLine): string {
  return `${who(s, spaceId, l.by)} ${VERB[l.action]} ${listTitles(l.titles)}`;
}

function dayTitle(day: string): string {
  if (day === todayISO()) return "Today";
  if (day === addDays(todayISO(), -1)) return "Yesterday";
  return fmtDayShort(new Date(`${day}T12:00:00`).getTime());
}

/** The grocery list's short history: the last two weeks, newest first, by day. */
export function ShopHistorySheet({ s, spaceId, isOpen, onOpenChange }: { s: State; spaceId: string; isOpen: boolean; onOpenChange: (open: boolean) => void }) {
  const lines = useMemo(() => historyFor(s.activity, spaceId, "shopping", 30), [s.activity, spaceId]);
  const days = useMemo(() => {
    const out: { day: string; lines: HistoryLine[] }[] = [];
    for (const l of lines) {
      const day = isoFromMs(l.at);
      if (out[out.length - 1]?.day === day) out[out.length - 1].lines.push(l);
      else out.push({ day, lines: [l] });
    }
    return out;
  }, [lines]);
  const close = (open: boolean) => { if (!open) haptic("soft"); onOpenChange(open); };
  return (
    <BottomSheet isOpen={isOpen} onOpenChange={close} label="Grocery history" height="hug" padding={4}>
      <VStack gap={4}>
        <HStack gap={2} vAlign="center" hAlign="between">
          <Heading level={2}>Grocery history</Heading>
          <IconButton size="lg" label="Close" variant="ghost" icon={<Icon icon={glyph("x")} />} onClick={() => close(false)} />
        </HStack>
        {days.length === 0 ? (
          <EmptyState isCompact title="Nothing yet" description="Who adds, buys or changes what shows up here for everyone in the space." />
        ) : (
          days.map((d) => (
            <VStack key={d.day} gap={1.5}>
              <Text type="supporting" color="secondary" weight="semibold">{dayTitle(d.day)}</Text>
              <List hasDividers>
                {d.lines.map((l) => (
                  <ListItem
                    key={l.id}
                    label={<Text>{historySentence(s, spaceId, l)}</Text>}
                    endContent={<Text type="supporting" color="secondary" hasTabularNumbers>{fmtTime(l.at)}</Text>}
                  />
                ))}
              </List>
            </VStack>
          ))
        )}
        <Text type="supporting" color="secondary">Kept for two weeks.</Text>
      </VStack>
    </BottomSheet>
  );
}
