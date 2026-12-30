"use client";
/**
 * Small shared pieces for every planner screen, so headers, tiles, rows and
 * feedback look and behave the same everywhere (Jakob's law inside the app).
 */
import { useCallback, type ReactNode } from "react";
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
import { useToast } from "@/components/ui/toast";
import { BackLink } from "./BackLink";
import { glyph } from "./glyph";
import { metaLine } from "./MetaLine";
import { hueFor, type Hue } from "./spaceHue";
import { atLocal, fmtDayShort, fmtFarDate, fmtTime, todayISO } from "@/lib/dates";
import { downloadReminderIcs, savedCopy } from "@/lib/calendarFile";
import { remindOf, resting, snoozeTo } from "@/lib/domain/remind";
import { lookOf, upText } from "@/lib/remindText";
import { isRepeat } from "@/lib/domain/repeat";
import { shopTouchLine, shopWhoDetail, taskTouchLine, taskWhoDetail } from "@/components/app/ListWho";
import { actions, getState, ME, memberName, spaceById, type ShopItem, type State, type Task } from "@/lib/store";
import { clean, isNewFor } from "@/lib/domain/taskDetails";
import { taskKindText } from "@/lib/kindText";
import { useTasksSeenAt } from "@/lib/seenTasks";
import { holdRow, letGo } from "@/lib/ticking";
import { useAdd } from "@/components/app/add/AddSheet";
import { KIND_ICON } from "@/components/app/add/kinds";
import { haptic } from "@/lib/prefs";
import { celebrate } from "@/lib/celebrate";
import { moment } from "@/lib/moments";
import { MoreButton, holdKey, swipeFor, HOLD_KEY, type ItemAction } from "./ItemMenu";
import { tr, trc } from "@/lib/i18n";
import { repeatShortText } from "@/lib/repeatText";
import { spaceLabel } from "@/lib/spaceName";

/**
 * A screen's name. `back`: a screen that isn't a tab, with the way back over its title (BackLink); an address is its home.
 * `isEndAbove`: a wide `end` stands on the line of the eyebrow, so the title keeps the whole width.
 */
export function PageHeader({ title, subtitle, end, eyebrow, back = false, isEndAbove = false }: { title: ReactNode; subtitle?: ReactNode; end?: ReactNode; eyebrow?: ReactNode; back?: boolean | string; isEndAbove?: boolean }) {
  const over = eyebrow && <Text type="supporting" color="secondary">{eyebrow}</Text>;
  const beside = end && <span className="no-shrink">{end}</span>;
  const head = (
    // Wraps rather than overflows: a long title or button word (Bulgarian, Ukrainian) on a 320 px phone.
    <HStack gap={3} vAlign="center" justify="between" wrap="wrap">
      <VStack gap={1} className={isEndAbove ? "page-head-main" : "page-head-main is-own-width"}>
        {isEndAbove ? <HStack gap={2} vAlign="center" justify="between">{over}{beside}</HStack> : over}
        <Heading level={1} type="display-3" textWrap="balance">{title}</Heading>
        {subtitle && <Text color="secondary" textWrap="pretty">{subtitle}</Text>}
      </VStack>
      {!isEndAbove && beside}
    </HStack>
  );
  return back ? <VStack gap={0}><BackLink home={back === true ? undefined : back} />{head}</VStack> : head;
}

export function SectionHeader({ id, title, action }: { id?: string; title: ReactNode; action?: ReactNode }) {
  return (
    <HStack justify="between" vAlign="center" gap={2} wrap="wrap" className="section-head">
      <Heading level={2} id={id} className="section-head-main" textWrap="balance">{title}</Heading>
      {action && <span className="no-shrink section-action">{action}</span>}
    </HStack>
  );
}

/** A small rounded square in one of the brand pastels: date numbers, initials, icons. */
export function Tile({ hue, children, size = "md", label, className }: { hue: Hue | "yellow" | "pink"; children: ReactNode; size?: "sm" | "md" | "lg"; label?: string; className?: string }) {
  return <span className={`tile tile-${size} hue-${hue}${className ? ` ${className}` : ""}`} aria-hidden={label ? undefined : true} aria-label={label} role={label ? "img" : undefined}>{children}</span>;
}

/** Filter by space: one tap, scrolls sideways, remembers your choice. */
export function SpaceFilter({ s, includeAll = true }: { s: State; includeAll?: boolean }) {
  return (
    <HStack gap={2} className="scroll-row" role="group" aria-label={tr("Show space")}>
      {includeAll && (
        <ToggleButton label={tr("All spaces")} size="md" isPressed={s.activeSpaceId === null} onPressedChange={() => actions.setActiveSpace(null)}>{tr("All")}</ToggleButton>
      )}
      {s.spaces.map((sp) => (
        <ToggleButton
          key={sp.id}
          label={spaceLabel(sp)}
          size="md"
          isPressed={s.activeSpaceId === sp.id}
          onPressedChange={(on) => actions.setActiveSpace(on ? sp.id : null)}
          icon={<span className={`swatch-dot hue-${hueFor(sp.kind)}`} aria-hidden />}
        >
          {spaceLabel(sp)}
        </ToggleButton>
      ))}
    </HStack>
  );
}

/** Toast that confirms a change and offers Undo (error recovery without a confirm dialog). */
export function useUndoToast() {
  const showToast = useToast();
  return useCallback(
    (message: ReactNode, undo?: () => void, /** one more thing to do about it, after Undo */ also?: { label: string; /** What a screen reader says, where the word alone is not enough. */ said?: string; onClick: () => void }) => {
      const back = undo && <Button label={tr("Undo")} variant="ghost" size="md" onClick={() => { undo(); dismiss(); }} />;
      const dismiss = showToast({
        body: message,
        uniqueID: "undo",
        endContent: also ? <HStack gap={1}>{back}<Button label={also.label} aria-label={also.said} variant="ghost" size="md" onClick={also.onClick} /></HStack> : back,
      });
      return dismiss;
    },
    [showToast],
  );
}

const dueText = (due: string | undefined) => {
  if (!due) return "";
  const today = todayISO();
  return due < today ? tr("overdue") : due === today ? tr("today") : fmtDayShort(atLocal(due, "12:00"));
};

/** Takes the last "Done: …" message away again. */
let doneToast: (() => void) | null = null;

/** A row's tick box, when the row is on screen. Asked for by the row, not by focus: an iPhone doesn't focus the box you tap. */
function boxOf(id: string): Element | null {
  for (const row of document.querySelectorAll(`main [${HOLD_KEY}="${CSS.escape(id)}"]`)) {
    const r = row.getBoundingClientRect();
    if (r.height && r.bottom > 0 && r.top < window.innerHeight) return row.querySelector('input[type="checkbox"]');
  }
  return null;
}

/** A row's words, with a line drawn through them once they're done (the row itself waits for it). */
/** A link as a title goes on below, not under the menu (shell.css); a word people say keeps whole. */
function RowTitle({ done, children }: { done: boolean; children: string }) {
  return <Text color={done ? "secondary" : "primary"} weight="medium" className={/\S{25}/.test(children) ? "row-title is-long" : "row-title"}><span className="strike" data-on={done || undefined}>{children}</span></Text>;
}

/** What you can do to a to-do: one set for the tick, the swipe and the hold menu. */
function useTaskVerbs() {
  const undoToast = useUndoToast();
  // Read the live store, never a stale render: swipe handlers are created once.
  function finish(id: string) {
    // The same box again before the row has left: a slip. All of it goes back, its message too.
    const slip = letGo(id);
    if (slip?.done) return actions.toggleTask(id);
    if (slip) { doneToast?.(); return actions.unfinishTask(slip as Task); }
    const now = getState().tasks.find((x) => x.id === id);
    if (now) holdRow(now); // it ticks where it is, then leaves (WCW-219)
    const r = actions.finishTask(id);
    if (!r || r.before.done) return;
    const { before, after } = r;
    const undo = () => { letGo(id); actions.unfinishTask(before); };
    // An encouraging moment of its own (WCW-100), at the row's tick box.
    // Clearing the last thing due in the space is the payoff: the full burst.
    // A chore whose next turn is later doesn't count as left to do; a reminder that has come up does.
    const at = boxOf(id);
    const today = todayISO();
    const clear = !getState().tasks.some((t) => t.spaceId === before.spaceId && !t.done && !resting(t, today) && (remindOf(t) || !t.repeat || !t.due || t.due <= today));
    if (clear) celebrate(at); else moment("done", at);
    // Say "done" once: the last one reads "Done: Call the vet. You're all caught up."
    if (after.done) { doneToast = undoToast(clear ? tr("Done: {title}. You’re all caught up.", { title: before.title }) : tr("Done: {title}", { title: before.title }), undo); return; }
    // repeating: it stays on the list, moved to the next turn
    const next = [remindOf(after) && after.due ? fmtFarDate(after.due, today) : dueText(after.due), after.assignee && after.assignee !== before.assignee ? tr("{name}’s turn", { name: memberName(getState(), after.assignee) }) : ""].filter(Boolean).join(", ");
    doneToast = undoToast(clear ? tr("Done: {title}. Next: {next}. You’re all caught up.", { title: before.title, next }) : tr("Done: {title}. Next: {next}", { title: before.title, next }), undo);
  }
  function remove(id: string) {
    const t = getState().tasks.find((x) => x.id === id);
    if (!t) return;
    actions.deleteTask(id);
    undoToast(tr("Deleted “{title}”", { title: t.title }), () => actions.restore("tasks", t));
  }
  function take(id: string) {
    const t = getState().tasks.find((x) => x.id === id);
    if (!t) return;
    actions.putTask({ ...t, assignee: ME });
    haptic("tap");
    undoToast(tr("You’re on “{title}”", { title: t.title }), () => actions.putTask(t));
  }
  function snooze(id: string) {
    const t = getState().tasks.find((x) => x.id === id);
    const r = t && remindOf(t);
    const later = t && snoozeTo(t, todayISO());
    if (!r || !later) return;
    actions.putTask({ ...t, remind: { ...r, later } });
    haptic("soft");
    undoToast(tr("“{title}” is back on {date}", { title: t.title, date: fmtDayShort(atLocal(later, "12:00")) }), () => actions.putTask(t));
  }
  return { finish, remove, take, snooze };
}

/**
 * Hold a to-do (or tap its row) for what you can do with it (WCW-093). Wrap the
 * list of `useTaskRows` rows in `<HoldMenu {...taskMenu}>`.
 */
export function useTaskMenu() {
  const add = useAdd();
  const { finish, remove, take, snooze } = useTaskVerbs();
  const undoToast = useUndoToast();
  const actionsFor = (id: string): ItemAction[] => {
    const s = getState();
    const t = s.tasks.find((x) => x.id === id);
    if (!t) return [];
    const shared = (spaceById(s, t.spaceId)?.members.length ?? 0) > 1;
    const d = clean(t as unknown as Record<string, unknown> & { due?: string });
    const remind = remindOf(t);
    const today = todayISO();
    return [
      { id: "edit", label: tr("Edit"), icon: "pencil", onSelect: () => add(remind ? "reminder" : "task", { taskId: t.id }) },
      t.done
        ? { id: "reopen", label: tr("Not done yet"), icon: "undo", onSelect: () => finish(t.id) }
        : { id: "done", label: remind && resting(t, today) ? tr("Done already") : tr("Done"), icon: "check", onSelect: () => finish(t.id) },
      // A long-term reminder (WCW-224): not this week, a day booked for it, or in the phone's own calendar too.
      ...(remind && !t.done ? [
        ...(snoozeTo(t, today) ? [{ id: "later", label: tr("Remind me in a week"), icon: "clock" as const, onSelect: () => snooze(t.id) }] : []),
        { id: "plan", label: tr("Make it a plan"), icon: "calendar" as const, onSelect: () => add("event", { title: t.title, spaceId: t.spaceId, ...(t.due && t.due >= today ? { date: t.due } : {}) }) },
        ...(t.due ? [{ id: "ics", label: tr("Save to your calendar app"), icon: "download" as const, onSelect: () => { downloadReminderIcs(t); undoToast(savedCopy()); } }] : []),
      ] : []),
      ...(shared && !t.done && !d.private && t.assignee !== ME ? [{ id: "take", label: tr("I’ll do it"), icon: "users" as const, onSelect: () => take(t.id) }] : []),
      { id: "delete", label: tr("Delete"), icon: "trash", isDestructive: true, onSelect: () => remove(t.id) },
    ];
  };
  const label = (id: string) => tr("Actions for {title}", { title: getState().tasks.find((x) => x.id === id)?.title ?? tr("task") });
  // Who added it (the author), changed it and did it, above the menu's rows (WCW-103).
  const noteFor = (id: string) => {
    const s = getState();
    const t = s.tasks.find((x) => x.id === id);
    return t ? taskWhoDetail(s, t) : undefined;
  };
  return { actionsFor, label, noteFor };
}

/**
 * A task row: tick the box, tap for details, hold for the menu (inside a
 * HoldMenu from useTaskMenu). Swipe right to left deletes (with Undo), left to
 * right shows Edit and More, the one rule on every list (WCW-101).
 */
export function useTaskRows(s: State, showSpace: boolean, /** The list is today's (WCW-261): only another day is worth a word, and none is a reproach. */ isToday = false) {
  const add = useAdd();
  const seenAt = useTasksSeenAt();
  const { finish } = useTaskVerbs();
  const { actionsFor } = useTaskMenu();
  return function taskRow(t: Task) {
    const repeat = isRepeat(t.repeat) ? (t.repeat.rotate?.length ? tr("{repeat}, in turns", { repeat: repeatShortText(t.repeat) }) : repeatShortText(t.repeat)) : "";
    const d = clean(t as unknown as Record<string, unknown> & { due?: string });
    const remind = remindOf(t);
    const when = remind ? (t.done ? "" : upText(t.due, todayISO())) : [isToday ? (t.due && t.due !== todayISO() ? fmtDayShort(atLocal(t.due, "12:00")) : "") : dueText(t.due), t.due && d.time ? fmtTime(atLocal(t.due, d.time)) : ""].filter(Boolean).join(", ");
    const sp = spaceById(s, t.spaceId);
    const meta = [
      showSpace && sp ? spaceLabel(sp) : "",
      when,
      d.place ?? "",
      d.private ? tr("Only you") : t.assignee === ME ? trc("person", "You") : t.assignee ? memberName(s, t.assignee) : "",
      repeat,
      taskTouchLine(s, t), // what someone else last did to it (WCW-103)
    ].filter(Boolean).join(" · ");
    const isNew = isNewFor(t, ME, seenAt);
    return (
      <ListItem
        key={t.id}
        itemKey={t.id}
        {...holdKey(t.id)}
        swipe={swipeFor(t.id, actionsFor(t.id))}
        onClick={() => add(remind ? "reminder" : "task", { taskId: t.id })}
        label={
          <HStack gap={1.5} vAlign="center">
            {remind && <span className="task-kind"><AIcon icon={glyph(lookOf(remind.about).icon)} size="sm" color="secondary" /></span>}
            {d.kind && <span className="task-kind" title={taskKindText(d.kind)}><AIcon icon={glyph(KIND_ICON[d.kind])} size="sm" color="secondary" /></span>}
            {d.private && <span className="task-kind" title={tr("Only you can see it")}><AIcon icon={glyph("lock")} size="sm" color="secondary" /></span>}
            <RowTitle done={t.done}>{t.title}</RowTitle>
          </HStack>
        }
        description={metaLine(meta)}
        startContent={<CheckboxInput label={tr("Done: {title}", { title: t.title })} isLabelHidden value={t.done} onChange={(on) => { if (on !== t.done) finish(t.id); }} />}
        endContent={
          // The quiet three-dot sits on every row that has actions (WCW-101), same menu as a hold.
          <HStack gap={1} vAlign="center">
            {!isToday && t.due && t.due < todayISO() && !t.done ? <Text type="supporting" color="inherit" className="text-attention">{tr("Overdue")}</Text>
            : isNew ? <Badge label={tr("New for you")} variant="purple" />
            : null}
            <MoreButton label={tr("More for {title}", { title: t.title })} actions={actionsFor(t.id)} />
          </HStack>
        }
      />
    );
  };
}

/** A row's quiet line as a node, so a long one wraps to a second line instead of ending in "…". */

/** Hold a shopping item for its menu (WCW-093): wrap its rows in `<HoldMenu {...shopMenu}>`. */
export function useShopMenu() {
  const add = useAdd();
  const { tick, remove } = useShopVerbs();
  const actionsFor = (id: string): ItemAction[] => {
    const x = getState().shopping.find((i) => i.id === id);
    if (!x) return [];
    return [
      x.done
        ? { id: "back", label: tr("Back on the list"), icon: "undo", onSelect: () => tick(x.id) }
        : { id: "got", label: tr("Got it"), icon: "check", onSelect: () => tick(x.id) },
      { id: "edit", label: tr("Edit"), icon: "pencil", onSelect: () => add("shopping", { shopId: x.id }) },
      { id: "remove", label: tr("Remove"), icon: "trash", isDestructive: true, onSelect: () => remove(x.id) },
    ];
  };
  const label = (id: string) => tr("Actions for {title}", { title: getState().shopping.find((i) => i.id === id)?.title ?? tr("item") });
  // Who added, changed and bought it, above the menu's rows (WCW-103).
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
  function tick(id: string, isSaid = false) {
    const x = getState().shopping.find((i) => i.id === id);
    if (!x) return;
    if (!x.done) haptic("tap");
    const isBack = letGo(id);
    if (!isBack) holdRow(x); // ticks in place, then leaves; tapped again before that, it is simply back
    actions.toggleShopping(id);
    if (!isSaid) return;
    if (isBack) doneToast?.();
    else if (!x.done) doneToast = undoToast(tr("In the basket: {title}", { title: x.title }), () => { letGo(id); if (getState().shopping.find((i) => i.id === id)?.done) actions.toggleShopping(id); });
  }
  function remove(id: string) {
    const x = getState().shopping.find((i) => i.id === id);
    if (!x) return;
    actions.deleteShopping(id);
    undoToast(tr("Removed {title}", { title: x.title }), () => actions.restore("shopping", x));
  }
  return { tick, remove };
}

/** A shopping row: tick when it's in the basket; swipe left to remove (with Undo), right for Edit and More; hold for the menu. */
export function useShopRows(s: State, /** Away from its list (WCW-261): the row says which space it is for, and a tick can be taken back once it has left. */ away?: { showSpace: boolean }) {
  const { tick } = useShopVerbs();
  const { actionsFor } = useShopMenu();
  return function shopRow(x: ShopItem) {
    return (
    <ListItem
      key={x.id}
      itemKey={x.id}
      {...holdKey(x.id)}
      swipe={swipeFor(x.id, actionsFor(x.id))}
      label={<RowTitle done={x.done}>{x.title}</RowTitle>}
      description={metaLine([away?.showSpace ? spaceLabel(spaceById(s, x.spaceId)!) : "", shopTouchLine(s, x)].filter(Boolean).join(" · "))}
      startContent={<CheckboxInput label={tr("In the basket: {title}", { title: x.title })} isLabelHidden value={x.done} onChange={(on) => { if (on !== x.done) tick(x.id, !!away); }} />}
      endContent={
        <HStack gap={1} vAlign="center">
          {x.qty ? <Text type="supporting" color="secondary" hasTabularNumbers>× {x.qty}</Text> : null}
          <MoreButton label={tr("More for {title}", { title: x.title })} actions={actionsFor(x.id)} />
        </HStack>
      }
    />
    );
  };
}
