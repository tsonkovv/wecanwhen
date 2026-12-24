"use client";
import { Icon } from "@astryxdesign/core/Icon";
import { ListItem } from "@astryxdesign/core/List";
import { Text } from "@astryxdesign/core/Text";
import { useAdd } from "@/components/app/add/AddSheet";
import { glyph } from "@/components/ui/glyph";
import { holdKey, MoreButton, swipeFor } from "@/components/ui/ItemMenu";
import { Tile, useTaskMenu } from "@/components/ui/kit";
import { metaLine } from "@/components/ui/MetaLine";
import { fmtFarDate, todayISO } from "@/lib/dates";
import { groupReminders, remindOf } from "@/lib/domain/remind";
import { isRepeat } from "@/lib/domain/repeat";
import { tr, trc } from "@/lib/i18n";
import { repeatText } from "@/lib/repeatText";
import { lookOf } from "@/lib/remindText";
import { spaceLabel } from "@/lib/spaceName";
import { inScope, ME, memberName, spaceById, type State, type Task } from "@/lib/store";
import { drawn, sitsDone, useHeldRows } from "@/lib/ticking";

/** The long-term reminders in the spaces on show, by where they stand. A row just ticked waits in its place, ticked (WCW-219). */
export function useReminders(s: State, today: string): { list: Task[]; up: Task[]; later: Task[]; done: Task[] } {
  const waiting = useHeldRows();
  const list = drawn(inScope(s, s.tasks), waiting).filter((t) => remindOf(t));
  const look = new Map(list.map((t) => [t.id, t]));
  const at = groupReminders(list.map((t) => ({ ...t, done: sitsDone(t, waiting) })), today);
  const seen = (xs: Task[]) => xs.map((t) => look.get(t.id)!);
  return { list, up: seen(at.up), later: seen(at.later), done: seen(at.done) };
}

/** One that rests: nothing to tick yet, so its picture and its date. */
export function useRestingRows(s: State, showSpace: boolean) {
  const add = useAdd();
  const { actionsFor } = useTaskMenu();
  const today = todayISO();
  return function restingRow(t: Task) {
    const look = lookOf(remindOf(t)?.about);
    const sp = spaceById(s, t.spaceId);
    const meta = [
      t.due ? fmtFarDate(t.due, today) : "",
      isRepeat(t.repeat) ? repeatText(t.repeat) : "",
      t.assignee === ME ? trc("person", "You") : t.assignee ? memberName(s, t.assignee) : "",
      showSpace && sp ? spaceLabel(sp) : "",
    ].filter(Boolean).join(" · ");
    return (
      <ListItem
        key={t.id}
        itemKey={t.id}
        {...holdKey(t.id)}
        swipe={swipeFor(t.id, actionsFor(t.id))}
        onClick={() => add("reminder", { taskId: t.id })}
        startContent={<Tile hue={look.hue}><Icon icon={glyph(look.icon)} /></Tile>}
        label={<Text weight="semibold">{t.title}</Text>}
        description={metaLine(meta)}
        endContent={<MoreButton label={tr("More for {title}", { title: t.title })} actions={actionsFor(t.id)} />}
      />
    );
  };
}
