"use client";
/**
 * Small shared pieces for every planner screen, so headers, tiles, rows and
 * feedback look and behave the same everywhere (Jakob's law inside the app).
 */
import { useCallback, useMemo, type ReactNode } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon as AIcon } from "@astryxdesign/core/Icon";
import { ListItem } from "@astryxdesign/core/List";
import { Text } from "@astryxdesign/core/Text";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { VStack } from "@astryxdesign/core/VStack";
import { createSwipe } from "@astryxdesign/core/Swipe";
import { useToast } from "@/components/ui/toast";
import { glyph } from "./glyph";
import { hueFor, type Hue } from "./spaceHue";
import { atLocal, fmtDayShort, fmtTime, todayISO } from "@/lib/dates";
import { isRepeat, repeatShort } from "@/lib/domain/repeat";
import { shopTouchLine, shopWhoDetail, taskTouchLine, taskWhoDetail } from "@/components/app/ListWho";
import { actions, getState, ME, memberName, spaceById, type ShopItem, type State, type Task } from "@/lib/store";
import { clean, isNewFor, KIND_LABEL } from "@/lib/domain/taskDetails";
import { useTasksSeenAt } from "@/lib/seenTasks";
import { useAdd } from "@/components/app/add/AddSheet";
import { KIND_ICON } from "@/components/app/add/kinds";
import { haptic } from "@/lib/prefs";
import { celebrate } from "@/lib/celebrate";
import { moment } from "@/lib/moments";
import { holdKey, type ItemAction } from "./ItemMenu";
import { tr } from "@/lib/i18n";

export function PageHeader({ title, subtitle, end, eyebrow }: { title: ReactNode; subtitle?: ReactNode; end?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <HStack gap={3} vAlign="center" justify="between">
      <VStack gap={1}>
        {eyebrow && <Text type="supporting" color="secondary">{eyebrow}</Text>}
        <Heading level={1} type="display-3" textWrap="balance">{title}</Heading>
        {subtitle && <Text color="secondary">{subtitle}</Text>}
      </VStack>
      {end && <span className="no-shrink">{end}</span>}
    </HStack>
  );
}

export function SectionHeader({ id, title, action }: { id?: string; title: string; action?: ReactNode }) {
  return (
    <HStack justify="between" vAlign="center" gap={2}>
      <Heading level={2} id={id}>{title}</Heading>
      {action && <span className="no-shrink">{action}</span>}
    </HStack>
  );
}

/** A small rounded square in one of the brand pastels: date numbers, initials, icons. */
export function Tile({ hue, children, size = "md", label }: { hue: Hue | "yellow" | "pink"; children: ReactNode; size?: "sm" | "md" | "lg"; label?: string }) {
  return <span className={`tile tile-${size} hue-${hue}`} aria-hidden={label ? undefined : true} aria-label={label} role={label ? "img" : undefined}>{children}</span>;
}

/** Filter by space: one tap, scrolls sideways, remembers your choice. */
export function SpaceFilter({ s, includeAll = true }: { s: State; includeAll?: boolean }) {
  return (
    <HStack gap={2} className="scroll-row" role="group" aria-label="Show space">
      {includeAll && (
        <ToggleButton label="All spaces" size="md" isPressed={s.activeSpaceId === null} onPressedChange={() => actions.setActiveSpace(null)}>All</ToggleButton>
      )}
      {s.spaces.map((sp) => (
        <ToggleButton
          key={sp.id}
          label={sp.name}
          size="md"
          isPressed={s.activeSpaceId === sp.id}
          onPressedChange={(on) => actions.setActiveSpace(on ? sp.id : null)}
          icon={<span className={`swatch-dot hue-${hueFor(sp.kind)}`} aria-hidden />}
        >
          {sp.name}
        </ToggleButton>
      ))}
    </HStack>
  );
}

/** Toast that confirms a change and offers Undo (error recovery without a confirm dialog). */
export function useUndoToast() {
  const showToast = useToast();
  return useCallback(
    (message: string, undo?: () => void) => {
      const dismiss = showToast({
        body: message,
        uniqueID: "undo",
        endContent: undo ? <Button label={tr("Undo")} variant="ghost" size="md" onClick={() => { undo(); dismiss(); }} /> : undefined,
      });
    },
    [showToast],
  );
}

const dueText = (due: string | undefined) => {
  if (!due) return "";
  const today = todayISO();
  return due < today ? "overdue" : due === today ? "today" : fmtDayShort(atLocal(due, "12:00"));
};

/** What you can do to a to-do: one set for the tick, the swipe and the hold menu. */
function useTaskVerbs() {
  const undoToast = useUndoToast();
  // Read the live store, never a stale render: swipe handlers are created once.
  function finish(id: string) {
    const r = actions.finishTask(id);
    if (!r || r.before.done) return;
    const { before, after } = r;
    // An encouraging moment of its own (WCW-100), from the tick box when that's what was
    // tapped. Clearing the last thing due in the space is the payoff: the full burst.
    // A chore whose next turn is later doesn't count as left to do.
    const at = document.activeElement instanceof HTMLInputElement ? document.activeElement : null;
    const today = todayISO();
    const clear = !getState().tasks.some((t) => t.spaceId === before.spaceId && !t.done && (!t.repeat || !t.due || t.due <= today));
    if (clear) celebrate(at); else moment("done", at);
    const cheer = clear ? "All done for now. " : "";
    if (after.done) return undoToast(`${cheer}Done: ${before.title}`, () => actions.unfinishTask(before));
    // repeating: it stays on the list, moved to the next turn
    const next = [dueText(after.due), after.assignee && after.assignee !== before.assignee ? `${memberName(getState(), after.assignee)}’s turn` : ""].filter(Boolean).join(", ");
    undoToast(`${cheer}Done: ${before.title}. Next: ${next}`, () => actions.unfinishTask(before));
  }
  function remove(id: string) {
    const t = getState().tasks.find((x) => x.id === id);
    if (!t) return;
    actions.deleteTask(id);
    undoToast(`Deleted “${t.title}”`, () => actions.restore("tasks", t));
  }
  function take(id: string) {
    const t = getState().tasks.find((x) => x.id === id);
    if (!t) return;
    actions.putTask({ ...t, assignee: ME });
    haptic("tap");
    undoToast(`You’re on “${t.title}”`, () => actions.putTask(t));
  }
  return { finish, remove, take };
}

/**
 * Hold a to-do (or tap its row) for what you can do with it (WCW-093). Wrap the
 * list of `useTaskRows` rows in `<HoldMenu {...taskMenu}>`.
 */
export function useTaskMenu() {
  const add = useAdd();
  const { finish, remove, take } = useTaskVerbs();
  const actionsFor = (id: string): ItemAction[] => {
    const s = getState();
    const t = s.tasks.find((x) => x.id === id);
    if (!t) return [];
    const shared = (spaceById(s, t.spaceId)?.members.length ?? 0) > 1;
    const d = clean(t as unknown as Record<string, unknown> & { due?: string });
    return [
      { id: "edit", label: "Edit", icon: "pencil", onSelect: () => add("task", { taskId: t.id }) },
      t.done
        ? { id: "reopen", label: "Not done yet", icon: "undo", onSelect: () => { actions.finishTask(t.id); } }
        : { id: "done", label: "Done", icon: "check", onSelect: () => finish(t.id) },
      ...(shared && !t.done && !d.private && t.assignee !== ME ? [{ id: "take", label: "I’ll do it", icon: "users" as const, onSelect: () => take(t.id) }] : []),
      { id: "delete", label: "Delete", icon: "trash", isDestructive: true, onSelect: () => remove(t.id) },
    ];
  };
  const label = (id: string) => `Actions for ${getState().tasks.find((x) => x.id === id)?.title ?? "to-do"}`;
  // Who added it (the author), changed it and did it, above the menu's rows (WCW-102).
  const noteFor = (id: string) => {
    const s = getState();
    const t = s.tasks.find((x) => x.id === id);
    return t ? taskWhoDetail(s, t) : undefined;
  };
  return { actionsFor, label, noteFor };
}

/**
 * A task row: tick the box, swipe right to finish and left to delete (with
 * Undo), tap for details, hold for the menu (inside a HoldMenu from useTaskMenu).
 * Every swipe verb also has a visible home: the checkbox, and Delete in the menu.
 */
export function useTaskRows(s: State, showSpace: boolean) {
  const add = useAdd();
  const seenAt = useTasksSeenAt();
  const { finish, remove } = useTaskVerbs();
  const swipe = useMemo(
    () =>
      createSwipe({
        leading: [{ id: "done", label: "Done", icon: <AIcon icon={glyph("check")} />, variant: "accent", onActivate: ({ itemKey }) => finish(String(itemKey)) }],
        trailing: [{ id: "delete", label: "Delete", icon: <AIcon icon={glyph("trash")} />, variant: "destructive", hasRemoval: true, onActivate: ({ itemKey }) => remove(String(itemKey)) }],
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  return function taskRow(t: Task) {
    const repeat = isRepeat(t.repeat) ? repeatShort(t.repeat) + (t.repeat.rotate?.length ? ", in turns" : "") : "";
    const d = clean(t as unknown as Record<string, unknown> & { due?: string });
    const when = [dueText(t.due), t.due && d.time ? fmtTime(atLocal(t.due, d.time)) : ""].filter(Boolean).join(", ");
    const meta = [
      showSpace ? spaceById(s, t.spaceId)?.name : "",
      when,
      d.place ?? "",
      d.private ? "Only you" : t.assignee === ME ? "You" : t.assignee ? memberName(s, t.assignee) : "",
      repeat,
      taskTouchLine(s, t), // what someone else last did to it (WCW-102)
    ].filter(Boolean).join(" · ");
    const isNew = isNewFor(t, ME, seenAt);
    return (
      <ListItem
        key={t.id}
        itemKey={t.id}
        {...holdKey(t.id)}
        swipe={swipe}
        onClick={() => add("task", { taskId: t.id })}
        label={
          <HStack gap={1.5} vAlign="center">
            {d.kind && <span className="task-kind" title={KIND_LABEL[d.kind]}><AIcon icon={glyph(KIND_ICON[d.kind])} size="sm" color="secondary" /></span>}
            {d.private && <span className="task-kind" title="Only you can see it"><AIcon icon={glyph("lock")} size="sm" color="secondary" /></span>}
            <Text hasStrikethrough={t.done} color={t.done ? "secondary" : "primary"} weight="medium">{t.title}</Text>
          </HStack>
        }
        description={meta || undefined}
        startContent={<CheckboxInput label={`Done: ${t.title}`} isLabelHidden value={t.done} onChange={(on) => { if (on !== t.done) finish(t.id); }} />}
        endContent={
          t.due && t.due < todayISO() && !t.done ? <Text type="supporting" color="inherit" className="text-attention">Overdue</Text>
          : isNew ? <Badge label="New for you" variant="purple" />
          : undefined
        }
      />
    );
  };
}

/** Hold a shopping item for its menu (WCW-093): wrap its rows in `<HoldMenu {...shopMenu}>`. */
export function useShopMenu() {
  const add = useAdd();
  const { tick, remove } = useShopVerbs();
  const actionsFor = (id: string): ItemAction[] => {
    const x = getState().shopping.find((i) => i.id === id);
    if (!x) return [];
    return [
      x.done
        ? { id: "back", label: "Back on the list", icon: "undo", onSelect: () => tick(x.id) }
        : { id: "got", label: "Got it", icon: "check", onSelect: () => tick(x.id) },
      { id: "edit", label: "Edit", icon: "pencil", onSelect: () => add("shopping", { shopId: x.id }) },
      { id: "remove", label: "Remove", icon: "trash", isDestructive: true, onSelect: () => remove(x.id) },
    ];
  };
  const label = (id: string) => `Actions for ${getState().shopping.find((i) => i.id === id)?.title ?? "item"}`;
  // Who added, changed and bought it, above the menu's rows (WCW-102).
  const noteFor = (id: string) => {
    const s = getState();
    const x = s.shopping.find((i) => i.id === id);
    return x ? shopWhoDetail(s, x) : undefined;
  };
  return { actionsFor, label, noteFor };
}

function useShopVerbs() {
  const undoToast = useUndoToast();
  // In the basket gets a tick you can feel; taking it out again stays quiet.
  function tick(id: string) {
    if (getState().shopping.find((i) => i.id === id)?.done === false) haptic("tap");
    actions.toggleShopping(id);
  }
  function remove(id: string) {
    const x = getState().shopping.find((i) => i.id === id);
    if (!x) return;
    actions.deleteShopping(id);
    undoToast(`Removed ${x.title}`, () => actions.restore("shopping", x));
  }
  return { tick, remove };
}

/** A shopping row: tick when it's in the basket; swipe left to remove (with Undo); hold for the menu. */
export function useShopRows(s: State) {
  const { tick, remove } = useShopVerbs();
  const swipe = useMemo(
    () =>
      createSwipe({
        leading: [{ id: "got", label: "Got it", icon: <AIcon icon={glyph("check")} />, variant: "accent", onActivate: ({ itemKey }) => tick(String(itemKey)) }],
        trailing: [{ id: "delete", label: "Remove", icon: <AIcon icon={glyph("trash")} />, variant: "destructive", hasRemoval: true, onActivate: ({ itemKey }) => remove(String(itemKey)) }],
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  return function shopRow(x: ShopItem) {
    return (
    <ListItem
      key={x.id}
      itemKey={x.id}
      {...holdKey(x.id)}
      swipe={swipe}
      label={<Text hasStrikethrough={x.done} color={x.done ? "secondary" : "primary"} weight="medium">{x.title}</Text>}
      description={shopTouchLine(s, x)}
      startContent={<CheckboxInput label={`In the basket: ${x.title}`} isLabelHidden value={x.done} onChange={(on) => { if (on !== x.done) tick(x.id); }} />}
      endContent={x.qty ? <Text type="supporting" color="secondary" hasTabularNumbers>× {x.qty}</Text> : undefined}
    />
    );
  };
}
