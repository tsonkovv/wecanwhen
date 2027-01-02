"use client";
/**
 * A long-term reminder (WCW-224): what, when, how often, how early. People often don't know
 * when the next check-up is due, only when the last one was, so either will do. An idea fills
 * in the rest, and the line above the button says in words when it will show up.
 */
import { useState } from "react";
import { Card } from "@astryxdesign/core/Card";
import { DateInput } from "@astryxdesign/core/DateInput";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Switch } from "@astryxdesign/core/Switch";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { VStack } from "@astryxdesign/core/VStack";
import type { FormProps } from "@/components/app/add/AddForms";
import { ChipRow, ChipStrip, IdeaRows } from "@/components/app/add/Chips";
import { SpaceChoice } from "@/components/app/add/SpaceChoice";
import { useTakers } from "@/components/app/add/CostParts";
import { Form } from "@/components/app/add/Form";
import { defaultSpaceId } from "@/components/app/SpaceSwitcher";
import { asDate } from "@/components/ui/dateTypes";
import { FitSegmented } from "@/components/ui/FitSegmented";
import { glyph } from "@/components/ui/glyph";
import { fmtFarDate, todayISO } from "@/lib/dates";
import { comesUp, firstDue, givenTopic, leadChoices, leadFor, monthsOf, remindOf, reopens, topicOf } from "@/lib/domain/remind";
import { occurrence, type Repeat } from "@/lib/domain/repeat";
import { tr, trn } from "@/lib/i18n";
import { haptic, weekStartDay } from "@/lib/prefs";
import { useEntitledSpaces } from "@/lib/pro";
import { notifyMoment } from "@/lib/push";
import { everyText, FIRST_IDEAS, ideaById, ideaLead, leadText, lookOf, openIdeas, type ReminderIdea } from "@/lib/remindText";
import { spaceLabel } from "@/lib/spaceName";
import { actions, spaceById, type State } from "@/lib/store";

/** The usual first: most things here come round once a year. */
const EVERY = [12, 6, 3, 24, 0];
const inMonths = (from: string, n: number) => occurrence({ every: "month", interval: 1, start: from }, n);
/** The next "MM-DD" from today on. */
const nextDay = (on: string, today: string) => { const d = `${today.slice(0, 4)}-${on}`; return d >= today ? d : inMonths(d, 12); };

/** Papers and health are yours: they go to your own space when you have one. The person can pick another. */
function spaceFor(s: State, about: ReminderIdea["about"] | undefined, usual: string): string {
  const own = about === "health" || about === "papers" ? s.spaces.find((x) => x.kind === "personal") : undefined;
  return own?.id ?? usual;
}

export function ReminderForm({ s, opts, onDone }: FormProps) {
  const [today] = useState(todayISO);
  const found = opts.taskId ? s.tasks.find((t) => t.id === opts.taskId) : undefined;
  const was = found && remindOf(found);
  const editing = was ? found : undefined;
  const start = editing ? undefined : ideaById(opts.idea);
  const pro = useEntitledSpaces().size > 0;
  const usualSpace = opts.spaceId ?? defaultSpaceId(s);

  const [title, setTitle] = useState(editing?.title ?? (start ? tr(start.title) : opts.title ?? ""));
  // Its topic: the one an idea or the saved reminder came with, until the words say otherwise.
  const [given, setGiven] = useState(() => (editing ? givenTopic(editing.title, was?.about) : start && givenTopic(tr(start.title), start.about)));
  const about = topicOf(title, given);
  const [months, setMonths] = useState(editing ? monthsOf(editing.repeat) : start?.months ?? 12);
  const [fromDone, setFromDone] = useState(editing ? !!editing.repeat?.fromDone : !!start?.fromDone);
  const [knows, setKnows] = useState<"next" | "last">(start?.fromDone ? "last" : "next");
  const [next, setNext] = useState<string | undefined>(editing?.due ?? (start?.on ? nextDay(start.on, today) : opts.date && opts.date > today ? opts.date : undefined)); // today is only the Add page's default, never a guess for something far off
  const [last, setLast] = useState<string | undefined>();
  const [lead, setLead] = useState<number | undefined>(was?.days ?? (start ? ideaLead(start) : undefined));
  // The space follows the topic until the person picks one.
  const [picked, setPicked] = useState<string | undefined>(editing?.spaceId ?? (opts.inSpace ? usualSpace : undefined));
  const spaceId = picked ?? spaceFor(s, about, usualSpace);
  const [whoSet, setWho] = useState(editing?.assignee ?? "");
  const [err, setErr] = useState<{ title?: string; date?: string }>({});

  const byLast = knows === "last" && months > 0;
  const due = byLast ? last && firstDue(last, months, fromDone, today) : next;
  const choices = leadChoices(months, editing && months === monthsOf(editing.repeat) ? was?.days : undefined);
  // A choice that is too early for the new rhythm falls back to the usual one.
  const days = lead !== undefined && choices.includes(lead) ? lead : leadFor(months);
  // Put off once, then changed: the new date and lead decide again.
  const later = was?.later && due === editing?.due && days === was.days ? was.later : undefined;
  // One that is over stays over when only its name changes, so there is no next day to tell.
  const over = !!editing?.done && !!due && !reopens(editing, { due, repeat: months || undefined });
  const up = due && !over && comesUp({ id: "", title: "", done: false, due, remind: { days, ...(later ? { later } : {}) } });
  const sp = spaceById(s, spaceId);
  const shared = !!sp && sp.kind !== "personal" && sp.members.length > 1;
  const who = editing || sp?.members.some((m) => m.id === whoSet) ? whoSet : ""; // the space moved on without that person
  const takers = useTakers(s, sp?.members ?? [], editing);
  const ideas = editing || title.trim() ? [] : openIdeas(s.tasks.filter((t) => remindOf(t) && !t.done).map((t) => t.title), FIRST_IDEAS.map((id) => ideaById(id)!));

  const take = (i: ReminderIdea) => {
    haptic("tap");
    setTitle(tr(i.title));
    setGiven(givenTopic(tr(i.title), i.about));
    setMonths(i.months);
    setFromDone(!!i.fromDone);
    setKnows(i.fromDone ? "last" : "next");
    setLead(ideaLead(i));
    if (i.on) setNext(nextDay(i.on, today));
    setErr({});
  };
  // "Or more" always means it is due now, so for what comes round every 2 years it starts at 2.
  const quick: [label: string, date: string][] = byLast
    ? [
        [trn(3, "{n} month ago", "{n} months ago"), inMonths(today, -3)], [trn(6, "{n} month ago", "{n} months ago"), inMonths(today, -6)],
        ...(months > 12 ? [[tr("A year ago"), inMonths(today, -12)], [trn(months / 12, "{n} year ago or more", "{n} years ago or more"), inMonths(today, -months)]] as [string, string][] : [[tr("A year ago or more"), inMonths(today, -12)]] as [string, string][]),
      ]
    : [[tr("In a month"), inMonths(today, 1)], [trn(3, "In {n} month", "In {n} months"), inMonths(today, 3)], [trn(6, "In {n} month", "In {n} months"), inMonths(today, 6)], [tr("In a year"), inMonths(today, 12)]];
  const date = byLast ? last : next;
  const pick = (d: string | undefined) => { (byLast ? setLast : setNext)(d); setErr((e) => ({ ...e, date: undefined })); };

  return (
    <Form
      submit={editing ? tr("Save") : tr("Add reminder")}
      onSubmit={() => {
        const name = title.trim();
        const wrong = { title: name ? undefined : tr("What shouldn’t be forgotten?"), date: due ? undefined : byLast ? tr("Pick roughly when it was.") : tr("Pick the day.") };
        if (!name || !due) return setErr(wrong);
        const t = name.charAt(0).toUpperCase() + name.slice(1);
        const repeat: Omit<Repeat, "start"> | undefined = months ? { every: "month", interval: months, ...(fromDone ? { fromDone: true } : {}) } : undefined;
        const done = byLast ? last : was?.last;
        const remind = { days, ...(about ? { about } : {}), ...(done ? { last: done } : {}), ...(later ? { later } : {}) };
        const said = up && up > today ? tr("“{title}” is quiet until {date}", { title: t, date: fmtFarDate(up, today) }) : tr("“{title}” is on Today", { title: t });
        if (editing) {
          const undo = actions.editReminder(editing.id, { title: t, due, assignee: who || undefined, repeat, remind });
          return onDone({ message: tr("Saved “{title}”", { title: t }), href: `/app/reminders?r=${editing.id}`, undo });
        }
        const id = actions.addTask(spaceId, t, due, who || undefined, repeat && { ...repeat, ...(byLast && last && !fromDone ? { start: last } : {}) }, {}, remind);
        // You land on the page with its row in view, so the page can't be showing another space only.
        if (s.activeSpaceId && s.activeSpaceId !== spaceId) actions.setActiveSpace(null);
        // Its phone alert is Pro (WCW-D137), so only someone who would get one is asked to turn alerts on.
        if (pro) notifyMoment("reminder");
        onDone({ message: said, href: "/app/reminders", landOn: id, undo: () => actions.unadd("tasks", [id]) });
      }}
    >
      <VStack gap={2}>
        <TextInput
          label={tr("What")}
          value={title}
          onChange={(v) => { setTitle(v); if (!v.trim()) setGiven(undefined); setErr((e) => ({ ...e, title: undefined })); }}
          placeholder={tr("Car insurance")}
          startIcon={about ? glyph(lookOf(about).icon) : undefined}
          hasAutoFocus={!editing && !start}
          enterKeyHint="done"
          autoComplete="off"
          status={err.title ? { type: "error", message: err.title } : undefined}
        />
        {ideas.length > 0 && (
          <IdeaRows label={tr("Ideas")} rows={2}>
            {ideas.map((i) => <ToggleButton key={i.id} label={tr(i.title)} isPressed={false} onPressedChange={() => take(i)} />)}
          </IdeaRows>
        )}
      </VStack>

      <ChipRow label={tr("How often")} isLabelShown chips={[...new Set([...EVERY, months])].map((m) => ({ value: String(m), label: everyText(m) }))} isPressed={(v) => v === String(months)} onPress={(v) => setMonths(Number(v))} />

      <VStack gap={2}>
        {!editing && months > 0 && (
          <FitSegmented label={tr("Which date do you know?")} value={knows} onChange={(v) => { haptic("tap"); setKnows(v as "next" | "last"); setErr({}); }} options={[{ value: "next", label: tr("Next time") }, { value: "last", label: tr("Last time") }]} />
        )}
        <DateInput
          label={byLast ? tr("When was it last?") : months ? tr("When is the next one?") : tr("When is it due?")}
          value={date ? asDate(date) : undefined}
          onChange={pick}
          min={byLast || editing ? undefined : asDate(today)}
          max={byLast ? asDate(today) : undefined}
          weekStartsOn={weekStartDay()}
          status={err.date ? { type: "error", message: err.date } : undefined}
        />
        <ChipStrip>
          <HStack gap={2} role="group" aria-label={tr("Quick days")}>
            {quick.map(([label, d]) => <ToggleButton key={label} label={label} isPressed={date === d} onPressedChange={() => { haptic("tap"); pick(d); }} />)}
          </HStack>
        </ChipStrip>
        {was?.last && <Text type="supporting" color="secondary">{tr("Last done {date}.", { date: fmtFarDate(was.last, today) })}</Text>}
      </VStack>

      {months > 0 && (
        <Switch
          label={tr("Count from the day it’s done")}
          description={fromDone ? tr("For check-ups and services: do it late and the next one moves too.") : tr("Off: the same date every time, like insurance.")}
          value={fromDone}
          onChange={setFromDone}
          labelSpacing="spread"
          labelPosition="start"
        />
      )}

      <ChipRow label={tr("Remind me")} isLabelShown chips={choices.map((d) => ({ value: String(d), label: leadText(d) }))} isPressed={(v) => v === String(days)} onPress={(v) => setLead(Number(v))} />

      {!editing && !opts.inSpace && s.spaces.length > 1 && (
        <VStack gap={2}>
          <SpaceChoice s={s} value={spaceId} onChange={(id) => { setPicked(id); setWho(""); }} />
          {sp && <Text type="supporting" color="secondary">{shared ? tr("Everyone in {space} sees it.", { space: spaceLabel(sp) }) : tr("Only you see it.")}</Text>}
        </VStack>
      )}
      {shared && (
        <ChipRow label={tr("Who")} isLabelShown chips={[{ value: "", label: tr("Anyone") }, ...takers]} isPressed={(v) => v === who} onPress={setWho} />
      )}

      {up && due && (
        <Card variant="muted" padding={3}>
          <HStack gap={2} vAlign="start" aria-live="polite">
            <Icon icon={glyph("tag")} color="secondary" />
            <Text type="supporting" textWrap="pretty">
              {byLast && `${tr("Next time: {date}.", { date: fmtFarDate(due, today) })} `}
              {up > today ? tr("Quiet until {date}, then on Today until it’s done.", { date: fmtFarDate(up, today) }) : tr("On Today right away, until it’s done.")}
            </Text>
          </HStack>
        </Card>
      )}
    </Form>
  );
}
