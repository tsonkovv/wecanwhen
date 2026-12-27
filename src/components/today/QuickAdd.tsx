"use client";
/**
 * Empty Today sections as one compact row you can type into (WCW-088, founder:
 * "those can be better"). Instead of a big centred "Nothing to buy" box, the
 * section offers its first action in place: type "milk, eggs" or "Bins every Tue"
 * and press Return. To-dos, chores and shopping are added at once (with Undo);
 * a plan opens the Add plan sheet with the line already read, because a plan's
 * time is worth a glance. The same one-line parsers as the Add forms (WCW-069).
 *
 * Under the line, one-tap ideas (WCW-092, founder: "quick fill buttons so you don't
 * type everything"): what this space did before first, then ideas for its kind and the
 * time of day (src/lib/domain/quickIdeas.ts). A tap does what typing the idea would.
 */
import { useMemo, useRef, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { IdeaRows } from "@/components/app/add/Chips";
import { useAdd } from "@/components/app/add/AddSheet";
import { defaultSpaceId } from "@/components/app/SpaceSwitcher";
import { glyph } from "@/components/ui/glyph";
import { PlusTick } from "@/components/ui/PlusTick";
import { showToast } from "@/components/ui/toast";
import { fmtDateShort, hhmmFromMs, todayISO } from "@/lib/dates";
import { parseQuickTask, type RepeatPick } from "@/lib/domain/quickEntry";
import { ideaKey, quickIdeas, type Idea } from "@/lib/domain/quickIdeas";
import { localIdea } from "@/lib/ideaText";
import { useBuySuggestions } from "@/lib/buys";
import { type RepeatUnit } from "@/lib/domain/repeat";
import { haptic } from "@/lib/prefs";
import { momentFeel } from "@/lib/moments";
import { withMark } from "@/components/ui/MomentMark";
import { actions, memberName, ME, spaceById, useAppState, type State } from "@/lib/store";
import { activeLang, msg, tr, trn } from "@/lib/i18n";
import { useNow } from "@/lib/useNow";
import { repeatText } from "@/lib/repeatText";

export type QuickKind = "task" | "chore" | "shopping" | "plan";

// `placeholder` shows how to type a line when there are no ideas under it. With ideas, the
// chips are the examples, so the line asks plainly instead of saying one of them again
// (QA lesson L-008 #2: "Milk, eggs, bread" sat right above the chips Milk, Bread, Eggs).
const COPY: Record<QuickKind, { label: string; placeholder: string; ask: string }> = {
  task: { label: msg("Add a to-do"), placeholder: msg("Call the vet tomorrow"), ask: msg("What needs doing?") },
  chore: { label: msg("Add a chore"), placeholder: msg("Bins every Tue"), ask: msg("What, and how often?") },
  shopping: { label: msg("Add to the list"), placeholder: msg("Milk, eggs, bread"), ask: msg("What do you need?") },
  plan: { label: msg("Add a plan"), placeholder: msg("Dinner Friday 7pm"), ask: msg("What, and when?") },
};

const RULE: Record<RepeatPick, { every: RepeatUnit; interval: number }> = {
  day: { every: "day", interval: 1 },
  week: { every: "week", interval: 1 },
  "2week": { every: "week", interval: 2 },
  month: { every: "month", interval: 1 },
};

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** Ideas for this kind of row in this space, best first. */
function useIdeas(kind: QuickKind, s: State, spaceId: string | undefined, max = 6): Idea[] {
  const at = useNow();
  const now = useMemo(() => new Date(at), [at]);
  const space = spaceId ? spaceById(s, spaceId) : undefined;
  const openShop = useMemo(() => s.shopping.filter((x) => x.spaceId === spaceId && !x.done).map((x) => x.title), [s.shopping, spaceId]);
  const bought = useBuySuggestions(spaceId ?? "", openShop, max);
  const lang = activeLang();
  return useMemo(() => {
    if (!spaceId) return [];
    const mine = <T extends { spaceId: string }>(xs: T[]) => xs.filter((x) => x.spaceId === spaceId);
    const t = now.getTime();
    const past = kind === "plan" ? mine(s.events).filter((e) => e.end < t).map((e) => ({ title: e.title, at: e.start, start: e.start }))
      : kind === "task" ? mine(s.tasks).filter((x) => x.done && !x.repeat && !x.remind).map((x) => ({ title: x.title, at: x.createdAt }))
      : kind === "chore" ? mine(s.tasks).filter((x) => x.repeat && !x.remind).map((x) => ({ title: x.title, at: x.createdAt }))
      : [];
    const open = kind === "shopping" ? openShop : mine(s.tasks).filter((x) => !x.done).map((x) => x.title);
    // In another language the list holds translated titles, so what's already there is checked again after.
    const there = new Set(open.map(ideaKey));
    return quickIdeas(kind, { spaceKind: space?.kind, now, past, bought, open, max }).map((i) => localIdea(i, lang)).filter((i) => !there.has(ideaKey(i.title ?? i.label)));
  }, [kind, s.events, s.tasks, spaceId, space?.kind, now, bought, openShop, max, lang]);
}

/** Adds a line as typed (or as an idea was written) and says so, with Undo. Plans open the sheet. */
function useCommit(kind: QuickKind) {
  const s = useAppState()!;
  const add = useAdd();
  const spaceId = defaultSpaceId(s);
  const space = spaceById(s, spaceId);
  const said = (message: string, undo: () => void) => {
    // Its own small moment, drawn in the toast that says what landed (WCW-100).
    const mk = kind === "shopping" ? "shopping" : "task";
    momentFeel(mk);
    const dismiss = showToast({ body: withMark(mk, message), endContent: <Button label={tr("Undo")} variant="ghost" size="md" onClick={() => { undo(); dismiss(); }} /> });
  };
  const commit = (text: string) => {
    if (!spaceId) return add(kind === "plan" ? "event" : kind === "shopping" ? "shopping" : "task");
    // A plan's day and time are worth a look: the sheet opens with the line already read.
    if (kind === "plan") return add("event", { title: text, spaceId });
    if (kind === "shopping") {
      const ids = actions.addShopping(spaceId, text.split(/,|\n/).map((x) => cap(x.trim())).filter(Boolean));
      const n = ids.length;
      return said(n === 1 ? tr("Added “{title}”", { title: cap(text.trim()) }) : trn(n, "Added {n} thing to buy", "Added {n} things to buy"), () => actions.unaddShopping(ids));
    }
    const people = (space?.members ?? []).filter((m) => m.id !== ME).map((m) => ({ id: m.id, name: memberName(s, m.id) }));
    const q = parseQuickTask(text, todayISO(), hhmmFromMs(Date.now()), people);
    const title = cap((q.title || text).trim());
    // A chore repeats: weekly unless the line says otherwise.
    const pick = q.repeat ?? (kind === "chore" ? "week" : undefined);
    const rule = pick ? RULE[pick] : undefined;
    const id = actions.addTask(spaceId, title, q.due ?? (rule ? todayISO() : undefined), q.who, rule);
    const when = [rule ? repeatText(rule).toLocaleLowerCase() : q.due ? fmtDateShort(q.due) : "", q.who ? memberName(s, q.who) : ""].filter(Boolean).join(", ");
    said(when ? tr("Added “{title}”, {when}", { title, when }) : tr("Added “{title}”", { title }), () => actions.unadd("tasks", [id]));
  };
  return { s, spaceId, commit };
}

/** Ideas as whole chips on up to two rows; a tap adds it. Also under a short shopping list. */
export function QuickIdeas({ kind, max }: { kind: QuickKind; max?: number }) {
  const { s, spaceId, commit } = useCommit(kind);
  const ideas = useIdeas(kind, s, spaceId, max);
  return <IdeaChips kind={kind} ideas={ideas} commit={commit} />;
}

function IdeaChips({ kind, ideas, commit }: { kind: QuickKind; ideas: Idea[]; commit: (line: string) => void }) {
  if (!ideas.length) return null;
  return (
    // One row at most, each with a + so it reads as "tap to add this", not more buttons
    // (Plamen 2026-12-16: a wall of pills). History comes first (quickIdeas), so once a space
    // has its own habits, those are what fit in the row.
    <IdeaRows label={kind === "plan" ? tr("Ideas for a plan") : kind === "shopping" ? tr("Often bought") : tr("Ideas")} className="quick-ideas btn-wrap" rows={1}>
      {ideas.map((i) => (
        <Button key={i.line} variant="ghost" icon={<Icon icon={glyph("plus")} />} label={i.label} onClick={() => { if (kind === "plan") haptic("tap"); commit(i.line); }} />
      ))}
    </IdeaRows>
  );
}

export function QuickAdd({ kind }: { kind: QuickKind }) {
  const { s, spaceId, commit } = useCommit(kind);
  const ideas = useIdeas(kind, s, spaceId);
  const add = useAdd();
  const [line, setLine] = useState("");
  const [added, setAdded] = useState(0);
  const box = useRef<HTMLSpanElement>(null);
  const copy = COPY[kind];

  const submit = () => {
    const text = line.trim();
    if (!text) {
      // Nothing typed: "Plan it" opens the full form; "Add" puts the cursor in the line.
      if (kind === "plan") return add("event", spaceId ? { spaceId } : undefined);
      return box.current?.querySelector("input")?.focus();
    }
    setLine("");
    commit(text);
    if (kind !== "plan") setAdded((n) => n + 1);
  };

  return (
    <VStack gap={2}>
        <HStack gap={2} vAlign="center" className="quick-add">
          <span className="grow" ref={box}>
            <TextInput
              label={tr(copy.label)}
              isLabelHidden
              value={line}
              onChange={setLine}
              onEnter={submit}
              placeholder={tr(ideas.length ? copy.ask : copy.placeholder)}
              enterKeyHint={kind === "plan" ? "next" : "done"}
              autoCapitalize="sentences"
              width="100%"
            />
          </span>
          <span className="no-shrink">
            <Button variant={line.trim() ? "primary" : "secondary"} label={kind === "plan" ? tr("Plan it") : tr("Add")} icon={kind === "plan" ? <Icon icon={glyph("arrowRight")} /> : <PlusTick added={added} />} onClick={submit} />
          </span>
        </HStack>
      <IdeaChips kind={kind} ideas={ideas} commit={commit} />
    </VStack>
  );
}
