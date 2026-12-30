"use client";
/**
 * Who did what on a shared list (WCW-103): groceries, to-dos and chores. The quiet
 * line under an item, the line at the top of its hold menu, and the list's short
 * history sheet. Every word goes through the languages layer (engineering/I18N.md):
 * whole sentences per doing and per "you or someone else", never glued from pieces.
 */
import { useMemo, useState } from "react";
import { BottomSheet } from "@astryxdesign/core/BottomSheet";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { List, ListItem } from "@astryxdesign/core/List";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { ME, spaceById, type ShopItem, type State, type Task } from "@/lib/store";
import { historyFor, lastTouch, type ActivityAction, type ActivityList, type HistoryLine } from "@/lib/domain/activity";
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

type Doing = "added" | "finished" | "edited" | "addedFinished" | "lastTurn";
type Touched = { spaceId: string; done: boolean; addedBy?: string; doneBy?: string; doneAt?: number; editedBy?: string; editedAt?: number };

/** "Added by Ana" / "Added by you": one sentence each (word order and case differ by language). */
function byLine(list: ActivityList, doing: Doing, mine: boolean, name: string): string {
  const v = { who: name };
  switch (doing) {
    case "added": return mine ? tr("Added by you") : tr("Added by {who}", v);
    case "edited": return mine ? tr("Changed by you") : tr("Changed by {who}", v);
    case "lastTurn": return mine ? tr("Last done by you") : tr("Last done by {who}", v);
    case "finished":
      if (list === "shopping") return mine ? tr("Bought by you") : tr("Bought by {who}", v);
      return mine ? tr("Done by you") : tr("Done by {who}", v);
    case "addedFinished":
      if (list === "shopping") return mine ? tr("Added and bought by you") : tr("Added and bought by {who}", v);
      return mine ? tr("Added and done by you") : tr("Added and done by {who}", v);
  }
}

const withTime = (line: string, at?: number) => (at ? `${line} · ${whenShort(at)}` : line);

/**
 * The quiet line under an item: what someone else last did to it ("Bought by Ana · 18:10").
 * Nothing for my own doings (I know what I did), in a one-person space, or for older items.
 * To-dos skip "added": a to-do given to you already says so ("New for you").
 */
export function touchLine(s: State, list: ActivityList, x: Touched, rowPerson?: string): string | undefined {
  if (!isShared(s, x.spaceId)) return undefined;
  const t = lastTouch(x);
  if (!t || t.by === ME || (list === "tasks" && t.action === "added")) return undefined;
  const doing: Doing = t.action === "bought" ? (x.done ? "finished" : "lastTurn") : t.action;
  // The row already names its person ("Jamie"): "Done · 19:21", not "Jamie · Done by Jamie".
  if (doing === "finished" && list === "tasks" && t.by === rowPerson) return withTime(tr("Done"), t.at);
  return withTime(byLine(list, doing, false, who(s, x.spaceId, t.by)), t.at);
}
export const shopTouchLine = (s: State, x: ShopItem) => touchLine(s, "shopping", x);
export const taskTouchLine = (s: State, t: Task) => (t.private ? undefined : touchLine(s, "tasks", { ...t, addedBy: t.by }, t.assignee));

/**
 * The whole story, for the top of the item's menu: who added it (the author), who changed it
 * last, who bought or did it. "Added by Ana · Changed by Jamie · 16:06 · Bought by you · 18:10";
 * the same person adding and finishing it is one part: "Added and bought by Jamie · 18:59".
 */
export function whoDetail(s: State, list: ActivityList, x: Touched): string | undefined {
  if (!isShared(s, x.spaceId)) return undefined;
  const name = (id: string) => who(s, x.spaceId, id);
  if (x.addedBy && x.done && x.doneBy === x.addedBy && !x.editedBy) {
    return withTime(byLine(list, "addedFinished", x.addedBy === ME, name(x.addedBy)), x.doneAt);
  }
  const parts: string[] = [];
  if (x.addedBy) parts.push(byLine(list, "added", x.addedBy === ME, name(x.addedBy)));
  if (x.editedBy) parts.push(withTime(byLine(list, "edited", x.editedBy === ME, name(x.editedBy)), x.editedAt));
  if (x.doneBy) parts.push(withTime(byLine(list, x.done ? "finished" : "lastTurn", x.doneBy === ME, name(x.doneBy)), x.doneAt));
  return parts.length ? parts.join(" · ") : undefined;
}
export const shopWhoDetail = (s: State, x: ShopItem) => whoDetail(s, "shopping", x);
export const taskWhoDetail = (s: State, t: Task) => (t.private ? undefined : whoDetail(s, "tasks", { ...t, addedBy: t.by }));

/** "Bread", "Bread and Milk", "Bread, Milk and Eggs", "Bread, Milk and 3 more". */
export function listTitles(titles: string[]): string {
  if (titles.length <= 1) return titles[0] ?? "";
  if (titles.length <= 3) return tr("{list} and {last}", { list: titles.slice(0, -1).join(", "), last: titles[titles.length - 1] });
  return trn(titles.length - 2, "{list} and {n} more", "{list} and {n} more", { list: titles.slice(0, 2).join(", ") });
}

/** "Ana bought Bread and Milk" / "You finished Bins": one sentence per doing, mine or someone's. */
function sentence(list: ActivityList, action: ActivityAction, mine: boolean, who: string, things: string, was?: string): string {
  if (action === "edited" && was) return mine ? tr("You renamed “{was}” to “{things}”", { was, things }) : tr("{who} renamed “{was}” to “{things}”", { who, was, things });
  switch (action) {
    case "added": return mine ? tr("You added {things}", { things }) : tr("{who} added {things}", { who, things });
    case "bought": return mine ? tr("You bought {things}", { things }) : tr("{who} bought {things}", { who, things });
    case "unbought": return mine ? tr("You put {things} back on the list", { things }) : tr("{who} put {things} back on the list", { who, things });
    case "done": return mine ? tr("You finished {things}", { things }) : tr("{who} finished {things}", { who, things });
    case "undone": return mine ? tr("You reopened {things}", { things }) : tr("{who} reopened {things}", { who, things });
    case "edited": return mine ? tr("You changed {things}", { things }) : tr("{who} changed {things}", { who, things });
    case "removed":
      if (list === "tasks") return mine ? tr("You deleted {things}", { things }) : tr("{who} deleted {things}", { who, things });
      return mine ? tr("You removed {things}", { things }) : tr("{who} removed {things}", { who, things });
    case "cleared": return mine ? tr("You cleared {things}", { things }) : tr("{who} cleared {things}", { who, things });
    case "kept": case "moved": case "missed": case "reopened": return ""; // about a plan, never in a list's history
  }
}

export function historySentence(s: State, spaceId: string, l: HistoryLine, list: ActivityList = "shopping"): string {
  return sentence(list, l.action, l.by === ME, who(s, spaceId, l.by), listTitles(l.titles), l.was);
}

function dayTitle(day: string): string {
  if (day === todayISO()) return tr("Today");
  if (day === addDays(todayISO(), -1)) return tr("Yesterday");
  return fmtDayShort(new Date(`${day}T12:00:00`).getTime());
}

/** A list's short history: the last two weeks, newest first, by day. */
export function HistorySheet({ s, spaceId, list, isOpen, onOpenChange }: { s: State; spaceId: string; list: ActivityList; isOpen: boolean; onOpenChange: (open: boolean) => void }) {
  useI18n(); // redraw when the language changes
  const lines = useMemo(() => historyFor(s.activity, spaceId, list, 30), [s.activity, spaceId, list]);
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
  const title = list === "shopping" ? tr("Grocery history") : tr("Task history");
  return (
    <BottomSheet isOpen={isOpen} onOpenChange={close} label={title} height="hug" padding={4}>
      <VStack gap={4}>
        <HStack gap={2} vAlign="center" hAlign="between">
          <Heading level={2}>{title}</Heading>
          <IconButton size="lg" label={tr("Close")} variant="ghost" icon={<Icon icon={glyph("x")} />} onClick={() => close(false)} />
        </HStack>
        {days.length === 0 ? (
          <EmptyState
            isCompact
            title={tr("Nothing yet")}
            description={list === "shopping"
              ? tr("Who adds, buys or changes what shows up here for everyone in the space.")
              : tr("Who adds, does or changes what shows up here for everyone in the space.")}
          />
        ) : (
          days.map((d) => (
            <VStack key={d.day} gap={1.5}>
              <Text type="supporting" color="secondary" weight="semibold">{dayTitle(d.day)}</Text>
              <List hasDividers>
                {d.lines.map((l) => (
                  <ListItem
                    key={l.id}
                    label={<Text>{historySentence(s, spaceId, l, list)}</Text>}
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

/** The quiet "History" button under a shared list, and its sheet. Nothing in a one-person space. */
export function ListHistory({ s, spaceId, list }: { s: State; spaceId: string; list: ActivityList }) {
  const [open, setOpen] = useState(false);
  useI18n();
  if (!isShared(s, spaceId)) return null;
  return (
    <>
      <HStack hAlign="center">
        <Button variant="ghost" size="md" label={tr("History")} icon={<Icon icon={glyph("clock")} />} onClick={() => { haptic("select"); setOpen(true); }} />
      </HStack>
      <HistorySheet s={s} spaceId={spaceId} list={list} isOpen={open} onOpenChange={setOpen} />
    </>
  );
}
