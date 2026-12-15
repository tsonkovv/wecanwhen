"use client";
/**
 * Empty Today sections as one compact row you can type into (WCW-088, founder:
 * "those can be better"). Instead of a big centred "Nothing to buy" box, the
 * section offers its first action in place: type "milk, eggs" or "Bins every Tue"
 * and press Return. To-dos, chores and shopping are added at once (with Undo);
 * a plan opens the Add plan sheet with the line already read, because a plan's
 * time is worth a glance. The same one-line parsers as the Add forms (WCW-069).
 */
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useAdd } from "@/components/app/add/AddSheet";
import { defaultSpaceId } from "@/components/app/SpaceSwitcher";
import { glyph } from "@/components/ui/glyph";
import { showToast } from "@/components/ui/toast";
import { fmtDateShort, hhmmFromMs, todayISO } from "@/lib/dates";
import { parseQuickTask, type RepeatPick } from "@/lib/domain/quickEntry";
import { repeatLabel, type RepeatUnit } from "@/lib/domain/repeat";
import { haptic } from "@/lib/prefs";
import { actions, memberName, ME, spaceById, useAppState } from "@/lib/store";

export type QuickKind = "task" | "chore" | "shopping" | "plan";

const COPY: Record<QuickKind, { label: string; placeholder: string }> = {
  task: { label: "Add a to-do", placeholder: "Call the vet tomorrow" },
  chore: { label: "Add a chore", placeholder: "Bins every Tue" },
  shopping: { label: "Add to the list", placeholder: "Milk, eggs, bread" },
  plan: { label: "Add a plan", placeholder: "Dinner Friday 7pm" },
};

const RULE: Record<RepeatPick, { every: RepeatUnit; interval: number }> = {
  day: { every: "day", interval: 1 },
  week: { every: "week", interval: 1 },
  "2week": { every: "week", interval: 2 },
  month: { every: "month", interval: 1 },
};

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export function QuickAdd({ kind }: { kind: QuickKind }) {
  const s = useAppState()!;
  const add = useAdd();
  const [line, setLine] = useState("");
  const [err, setErr] = useState("");
  const copy = COPY[kind];
  const spaceId = defaultSpaceId(s);
  const space = spaceById(s, spaceId);

  const done = (message: string, undo: () => void) => {
    haptic("success");
    setLine("");
    const dismiss = showToast({ body: message, endContent: <Button label="Undo" variant="ghost" size="md" onClick={() => { undo(); dismiss(); }} /> });
  };

  const submit = () => {
    const text = line.trim();
    if (!text) return setErr(kind === "shopping" ? "Type what to buy." : "Type what needs doing.");
    if (!spaceId) return add(kind === "plan" ? "event" : kind === "shopping" ? "shopping" : "task");
    if (kind === "plan") {
      // A plan's day and time are worth a look: the sheet opens with the line already read.
      setLine("");
      return add("event", { title: text, spaceId });
    }
    if (kind === "shopping") {
      const ids = actions.addShopping(spaceId, text.split(/,|\n/).map((x) => cap(x.trim())));
      const n = ids.length;
      return done(n === 1 ? `Added “${cap(text)}”` : `Added ${n} things to buy`, () => ids.forEach((id) => actions.deleteShopping(id)));
    }
    const people = (space?.members ?? []).filter((m) => m.id !== ME).map((m) => ({ id: m.id, name: memberName(s, m.id) }));
    const q = parseQuickTask(text, todayISO(), hhmmFromMs(Date.now()), people);
    const title = cap((q.title || text).trim());
    // A chore repeats: weekly unless the line says otherwise.
    const pick = q.repeat ?? (kind === "chore" ? "week" : undefined);
    const rule = pick ? RULE[pick] : undefined;
    const id = actions.addTask(spaceId, title, q.due ?? (rule ? todayISO() : undefined), q.who, rule);
    const when = [rule ? repeatLabel(rule).toLowerCase() : q.due ? fmtDateShort(q.due) : "", q.who ? memberName(s, q.who) : ""].filter(Boolean).join(", ");
    done(`Added “${title}”${when ? `, ${when}` : ""}`, () => actions.deleteTask(id));
  };

  return (
        <HStack gap={2} vAlign="center" className="quick-add">
          <span className="grow">
            <TextInput
              label={copy.label}
              isLabelHidden
              value={line}
              onChange={(v) => { setLine(v); if (err) setErr(""); }}
              onEnter={submit}
              placeholder={copy.placeholder}
              enterKeyHint={kind === "plan" ? "next" : "done"}
              autoCapitalize="sentences"
              width="100%"
              status={err ? { type: "error", message: err } : undefined}
              statusVariant="tooltip"
            />
          </span>
          <span className="no-shrink">
            <Button variant={line.trim() ? "primary" : "secondary"} label={kind === "plan" ? "Plan it" : "Add"} icon={<Icon icon={glyph(kind === "plan" ? "arrowRight" : "plus")} />} onClick={submit} />
          </span>
        </HStack>
  );
}
