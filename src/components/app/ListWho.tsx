"use client";
/**
 * Who did what on a shared grocery list (WCW-102): the quiet line under an item,
 * the line at the top of its hold menu, and the list's short history sheet.
 * Every word goes through the languages layer (engineering/I18N.md): whole sentences
 * per doing and per "you or someone else", never glued from pieces.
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
import { ME, spaceById, type ShopItem, type State } from "@/lib/store";
import { historyFor, lastTouch, type ActivityAction, type HistoryLine } from "@/lib/domain/activity";
import { tr, trn, useI18n } from "@/lib/i18n";
import { addDays, fmtDayShort, fmtTime, isoFromMs, todayISO } from "@/lib/dates";
import { haptic } from "@/lib/prefs";

/** A shared space: more than one person, so "who" means something. */
export const isShared = (s: State, spaceId: string) => (spaceById(s, spaceId)?.members.length ?? 0) > 1;

/**
 * A person as the list names them: "You" for this account, their name in that space,
 * "Someone" for a member without a name (never an email part), "Former member" once gone.
 */
export function who(s: State, spaceId: string, id: string): string {
  if (id === ME) return tr("You");
  const m = spaceById(s, spaceId)?.members.find((x) => x.id === id);
  if (!m) return tr("Former member"); // FORMER_MEMBER
  return m.name.trim() || tr("Someone");
}

/** "18:10" today, "Yesterday 18:10", "Mon 14 Dec" before that. */
export function whenShort(at: number): string {
  const day = isoFromMs(at);
  if (day === todayISO()) return fmtTime(at);
  if (day === addDays(todayISO(), -1)) return tr("Yesterday {time}", { time: fmtTime(at) });
  return fmtDayShort(at);
}

/** "Added by Ana" / "Added by you", one sentence each (word order and case differ by language). */
function byLine(action: "added" | "bought" | "edited", mine: boolean, name: string): string {
  if (action === "added") return mine ? tr("Added by you") : tr("Added by {who}", { who: name });
  if (action === "bought") return mine ? tr("Bought by you") : tr("Bought by {who}", { who: name });
  return mine ? tr("Changed by you") : tr("Changed by {who}", { who: name });
}

/**
 * The quiet line under a grocery item: what someone else last did to it ("Bought by Ana · 18:10").
 * Nothing for my own doings (I know what I did), in a one-person space, or for older items.
 */
export function shopTouchLine(s: State, x: ShopItem): string | undefined {
  if (!isShared(s, x.spaceId)) return undefined;
  const t = lastTouch(x);
  if (!t || t.by === ME) return undefined;
  const line = byLine(t.action, false, who(s, x.spaceId, t.by));
  return t.at ? `${line} · ${whenShort(t.at)}` : line;
}

/** Everything known about the item, for the top of its menu: "Added by Ana · Bought by you, 18:10". */
export function shopWhoDetail(s: State, x: ShopItem): string | undefined {
  if (!isShared(s, x.spaceId)) return undefined;
  const part = (action: "added" | "bought" | "edited", id: string, at?: number) => {
    const line = byLine(action, id === ME, who(s, x.spaceId, id));
    return at ? `${line}, ${whenShort(at)}` : line;
  };
  const parts: string[] = [];
  if (x.addedBy) parts.push(part("added", x.addedBy));
  if (x.editedBy) parts.push(part("edited", x.editedBy, x.editedAt));
  if (x.done && x.doneBy) parts.push(part("bought", x.doneBy, x.doneAt));
  return parts.length ? parts.join(" · ") : undefined;
}

/** "Bread", "Bread and Milk", "Bread, Milk and Eggs", "Bread, Milk and 3 more". */
export function listTitles(titles: string[]): string {
  if (titles.length <= 1) return titles[0] ?? "";
  if (titles.length <= 3) return tr("{list} and {last}", { list: titles.slice(0, -1).join(", "), last: titles[titles.length - 1] });
  return trn(titles.length - 2, "{list} and {n} more", "{list} and {n} more", { list: titles.slice(0, 2).join(", ") });
}

/** "Ana bought Bread and Milk" / "You bought Bread": one sentence per doing, mine or someone's. */
function sentence(action: ActivityAction, mine: boolean, who: string, things: string): string {
  switch (action) {
    case "added": return mine ? tr("You added {things}", { things }) : tr("{who} added {things}", { who, things });
    case "bought": return mine ? tr("You bought {things}", { things }) : tr("{who} bought {things}", { who, things });
    case "unbought": return mine ? tr("You put {things} back on the list", { things }) : tr("{who} put {things} back on the list", { who, things });
    case "edited": return mine ? tr("You changed {things}", { things }) : tr("{who} changed {things}", { who, things });
    case "removed": return mine ? tr("You removed {things}", { things }) : tr("{who} removed {things}", { who, things });
    case "cleared": return mine ? tr("You cleared {things}", { things }) : tr("{who} cleared {things}", { who, things });
  }
}

export function historySentence(s: State, spaceId: string, l: HistoryLine): string {
  return sentence(l.action, l.by === ME, who(s, spaceId, l.by), listTitles(l.titles));
}

function dayTitle(day: string): string {
  if (day === todayISO()) return tr("Today");
  if (day === addDays(todayISO(), -1)) return tr("Yesterday");
  return fmtDayShort(new Date(`${day}T12:00:00`).getTime());
}

/** The grocery list's short history: the last two weeks, newest first, by day. */
export function ShopHistorySheet({ s, spaceId, isOpen, onOpenChange }: { s: State; spaceId: string; isOpen: boolean; onOpenChange: (open: boolean) => void }) {
  useI18n(); // redraw when the language changes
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
    <BottomSheet isOpen={isOpen} onOpenChange={close} label={tr("Grocery history")} height="hug" padding={4}>
      <VStack gap={4}>
        <HStack gap={2} vAlign="center" hAlign="between">
          <Heading level={2}>{tr("Grocery history")}</Heading>
          <IconButton size="lg" label={tr("Close")} variant="ghost" icon={<Icon icon={glyph("x")} />} onClick={() => close(false)} />
        </HStack>
        {days.length === 0 ? (
          <EmptyState isCompact title={tr("Nothing yet")} description={tr("Who adds, buys or changes what shows up here for everyone in the space.")} />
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
        <Text type="supporting" color="secondary">{tr("Kept for two weeks.")}</Text>
      </VStack>
    </BottomSheet>
  );
}
