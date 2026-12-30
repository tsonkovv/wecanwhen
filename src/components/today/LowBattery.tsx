"use client";
/**
 * "Low battery today" (WCW-260, Wave 1 slice 2): one tap, and the app proposes a lighter day. What is ticked is what would
 * change, and nothing does before "Make it lighter"; a plan with somebody in it is only asked about. Afterwards the card
 * says what became of it for the rest of the day, with Undo for all of it at once.
 *
 * The battery in it is the one thing that moves: it fills a little with everything you let go of, and all the way with yes.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { CheckboxList, CheckboxListItem } from "@astryxdesign/core/CheckboxList";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { List, ListItem } from "@astryxdesign/core/List";
import { RadioList, RadioListItem } from "@astryxdesign/core/RadioList";
import { StackItem } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { DayRow, weekFrom } from "@/components/app/add/DayRow";
import { Fold } from "@/components/ui/Fold";
import { glyph } from "@/components/ui/glyph";
import { metaLine } from "@/components/ui/MetaLine";
import { Reflow } from "@/components/ui/Reflow";
import { Swap } from "@/components/ui/Swap";
import { useToast } from "@/components/ui/toast";
import { cloudEnabled } from "@/lib/cloud/client";
import { addDays, atLocal, fmtDateShort, fmtTime, fmtTimeRange, isoFromMs } from "@/lib/dates";
import { viewOf } from "@/lib/domain/asks";
import { namesOf, whenText, whyText } from "@/lib/dropText";
import { tr, trn } from "@/lib/i18n";
import { logOwner } from "@/lib/logWatch";
import { goesTo, hasMore, lighterDay, makeLighter, planWord, putBack, suggested, type Choice, type LightPlan, type LightTask, type LowDay, type PlanChoice } from "@/lib/lowBattery";
import { dropLow, noteLow, useLowDay } from "@/lib/lowDay";
import { haptic, prefersReducedMotion } from "@/lib/prefs";
import { openPlanCard } from "@/lib/shareCards";
import { sayInChat } from "@/lib/sayInChat";
import { spaceLabel } from "@/lib/spaceName";
import { ME, memberName, spaceById, type State } from "@/lib/store";
import { countWave1 } from "@/lib/togetherCount";

/** More tasks than this and the rest waits behind a tap; how many go is on the row above all the same. */
const SHOWN = 5;
/** So many of them by name on that row. */
const NAMED = 3;
/** As full as it is on a low-battery day, with everything let go of, and after yes. */
const LOW = 0.2, LIGHTER = 0.7, FULL = 0.94;

function Battery({ level }: { level: number }) {
  return <span className="low-battery" data-low={level < 0.4 || undefined} aria-hidden><span className="low-cell"><span className="low-fill" style={{ transform: `translateX(${(level - 1) * 100}%)` }} /></span></span>;
}

const oneLine = (text: string) => text.replace(/ /g, "\u00a0");
const dayText = (day: string, today: string) => (day === addDays(today, 1) ? tr("Tomorrow") : oneLine(fmtDateShort(day)));

/** One thing that would change: ticked it does, and what it is exactly unfolds under it. */
function Row({ label, text, isOn, onTick, choose, isOpen, onOpen, children }: { label: string; text?: string; isOn: boolean; onTick: (on: boolean) => void; /** What the arrow at its end is called. */ choose?: string; isOpen?: boolean; onOpen?: () => void; children?: ReactNode }) {
  return (
    <VStack gap={0}>
      <HStack gap={2} vAlign="start">
        <StackItem size="fill"><CheckboxInput label={label} description={text} value={isOn} onChange={(on) => { haptic("tap"); onTick(on); }} width="100%" /></StackItem>
        {children && choose && <IconButton variant="ghost" size="lg" label={choose} icon={<Icon icon={glyph("chevronDown")} />} aria-expanded={!!isOpen} className="low-more" onClick={() => { haptic("tap"); onOpen?.(); }} />}
      </HStack>
      <Fold>{isOpen && children ? <div className="low-choose">{children}</div> : null}</Fold>
    </VStack>
  );
}

/** What could go, a tick each. Nothing has changed yet. */
function Offer({ s, now, today, onLevel, onYes, onNo }: { s: State; now: number; today: string; onLevel: (x: number) => void; onYes: (d: LowDay) => void; onNo: () => void }) {
  const l = useMemo(() => lighterDay(s, now), [s, now]);
  const [own, setOwn] = useState<Partial<Omit<Choice, "tasks" | "plans">> & { tasks: Record<string, boolean>; plans: Record<string, PlanChoice> }>({ tasks: {}, plans: {} });
  const [open, setOpen] = useState<string>(), [showAll, setShowAll] = useState(false);
  const toggle = (id: string) => () => setOpen((o) => (o === id ? undefined : id));
  // What I touched stays as I left it, whatever comes in from the others meanwhile.
  const app = suggested(l), picked = (p: LightPlan) => { const x = own.plans[p.id]; return x && (x === "keep" || goesTo(p, x)) ? x : p.choice; };
  const c: Choice = { ...app, ...own, tasks: l.tasks.filter((t) => own.tasks[t.id] ?? t.waits).map((t) => t.id), plans: Object.fromEntries(l.plans.map((p) => [p.id, picked(p)])) };
  const moving = l.plans.filter((p) => goesTo(p, c.plans[p.id])), asked = [...new Set(moving.flatMap((p) => p.asks))];
  const count = c.tasks.length + 2 * moving.length + (l.sleep && c.sleep ? 2 : 0), all = l.tasks.length + 2 * l.plans.length + (l.sleep ? 2 : 0);
  const level = LOW + (all ? (count / all) * (LIGHTER - LOW) : 0);
  useEffect(() => onLevel(level), [level, onLevel]);

  // Those that would go come first: they are what the yes is about.
  const tasks = [...l.tasks.filter((t) => t.waits), ...l.tasks.filter((t) => !t.waits)], shown = showAll || tasks.length === SHOWN + 1 ? tasks : tasks.slice(0, SHOWN);
  const pickTasks = (ids: readonly string[], of: readonly { id: string }[]) => setOwn((o) => ({ ...o, tasks: { ...o.tasks, ...Object.fromEntries(of.map((t) => [t.id, ids.includes(t.id)])) } }));
  const going = tasks.filter((t) => c.tasks.includes(t.id)).map((t) => t.title);
  const aboutTask = (t: LightTask) => {
    const x = s.tasks.find((y) => y.id === t.id), sp = spaceById(s, t.spaceId);
    return [t.time ? fmtTime(atLocal(today, t.time)) : "", x?.due && x.due < today ? fmtDateShort(x.due) : "", s.spaces.length > 1 && sp ? spaceLabel(sp) : "", sp && sp.members.length > 1 && !x?.assignee ? tr("for anyone") : ""].filter(Boolean).join(" · ");
  };
  const when = (w: { start: number; end: number }) => (isoFromMs(w.start) === today ? fmtTimeRange(w.start, w.end) : oneLine(whenText(w).replace(" · ", " ")));
  const aboutPlan = (p: LightPlan) => {
    const to = c.plans[p.id], w = goesTo(p, to);
    if (!w) return tr("As planned: {when}", { when: when(p) });
    const others = spaceById(s, p.spaceId)?.members.filter((m) => m.id !== ME).map((m) => m.id) ?? [];
    return [
      to === "short" ? tr("30 minutes of it: {when}.", { when: when(w) }) : tr("Another day: {when}.", { when: when(w) }),
      p.alone ? "" : p.asks.length === 1 ? tr("It changes only when {name} says yes.", { name: memberName(s, p.asks[0]) })
        : p.asks.length ? tr("It changes only when one of them says yes: {names}.", { names: namesOf(s, p.asks) })
        : tr("Not in the app yet, so tell them yourself: {names}.", { names: namesOf(s, others) }),
    ].filter(Boolean).join(" ");
  };
  const pickPlan = (p: LightPlan, x: PlanChoice) => setOwn((o) => ({ ...o, plans: { ...o.plans, [p.id]: x } }));
  // My name as they know it, in the space of the plan that is asked about.
  const me = (moving.length && spaceById(s, moving[0].spaceId)?.members.find((m) => m.id === ME)?.name) || s.profile.name;
  return (
    <VStack gap={4}>
      {tasks.length > 0 && (
        <Row label={going.length ? trn(going.length, "{n} task can wait", "{n} tasks can wait") : tr("My tasks can wait")} text={going.length ? tr("To {day}: {tasks}", { day: dayText(c.to, today), tasks: `${going.slice(0, NAMED).join(", ")}${going.length > NAMED ? "…" : ""}` }) : undefined}
          isOn={going.length > 0} choose={tr("Choose the tasks and the day")} isOpen={open === "tasks"} onOpen={toggle("tasks")}
          onTick={(on) => { if (on && !app.tasks.length) setOpen("tasks"); else pickTasks(on ? app.tasks : [], tasks); }}>
          <VStack gap={3}>
            <CheckboxList label={tr("Which tasks can wait?")} value={c.tasks} density="compact" onChange={(ids) => { haptic("tap"); pickTasks(ids, shown); }}>
              {shown.map((t) => <CheckboxListItem key={t.id} value={t.id} label={<Text textWrap="pretty">{t.title}</Text>} aria-label={t.title} description={metaLine(aboutTask(t))} />)}
            </CheckboxList>
            {tasks.length > shown.length && <Button variant="ghost" width="100%" label={trn(tasks.length - shown.length, "Show {n} more", "Show {n} more")} onClick={() => { haptic("tap"); setShowAll(true); }} />}
            <Text type="label">{tr("Move to")}</Text>
            <DayRow days={weekFrom(addDays(today, 1))} today={today} value={c.to} onPick={(d) => d && d > today && setOwn((o) => ({ ...o, to: d }))} />
          </VStack>
        </Row>
      )}
      {l.plans.map((p) => (
        <Row key={p.id} label={p.title} text={aboutPlan(p)} isOn={!!goesTo(p, c.plans[p.id])} choose={tr("Choose for {plan}", { plan: p.title })} isOpen={open === p.id} onOpen={toggle(p.id)}
          onTick={(on) => pickPlan(p, !on ? "keep" : p.choice !== "keep" ? p.choice : p.short ? "short" : "later")}>
          {/* One way to go: the tick says it all. */}
          {p.short && p.later && (
            <RadioList label={tr("Choose for {plan}", { plan: p.title })} isLabelHidden value={c.plans[p.id]} onChange={(v) => { haptic("tap"); pickPlan(p, v as PlanChoice); }}>
              <RadioListItem value="short" label={tr("30 minutes of it")} description={metaLine(when(p.short))} />
              <RadioListItem value="later" label={tr("Another day")} description={metaLine(whenText(p.later))} />
              <RadioListItem value="keep" label={tr("As planned")} />
            </RadioList>
          )}
        </Row>
      ))}
      {l.sleep && <Row label={tr("Keep my sleep free")} text={tr("{when}, after your night shift. The others see you as busy then.", { when: when(l.sleep) })} isOn={c.sleep} onTick={(on) => setOwn((o) => ({ ...o, sleep: on }))} />}
      <Fold>{asked.length > 0 && <Row label={asked.length === 1 ? tr("Tell {name} why", { name: memberName(s, asked[0]) }) : tr("Tell them why")} text={`“${whyText(me, true)}”`} isOn={c.tells} onTick={(on) => setOwn((o) => ({ ...o, tells: on }))} />}</Fold>
      {l.next && <Text type="supporting" color="secondary" textWrap="pretty">{tr("Your next time together: {when}", { when: when(l.next) })}</Text>}
      <HStack gap={2} wrap="wrap">
        <Button variant="primary" size="lg" label={count ? tr("Make it lighter") : tr("Take it easy")} onClick={() => onYes(makeLighter(l, c, Date.now()))} />
        <Button variant="secondary" size="lg" label={tr("Not now")} onClick={onNo} />
      </HStack>
    </VStack>
  );
}

/** What became of it, for the rest of the day. */
function Lightened({ s, low, now, onUndo }: { s: State; low: LowDay; now: number; onUndo: () => void }) {
  const showToast = useToast();
  const plans = low.plans.flatMap((p) => {
    const w = planWord(s, p, now), e = s.events.find((x) => x.id === p.id);
    if (!e) return [];
    const by = "by" in w && w.by ? memberName(s, w.by) : "", asked = s.asks.find((a) => a.id === p.ask), sp = spaceById(s, e.spaceId);
    const waits = w.is === "waiting" && asked ? namesOf(s, viewOf(s, asked, now, cloudEnabled)?.waiting ?? []) : "";
    const text = w.is === "waiting" ? [whenText({ ...p.to }), waits ? tr("Waiting for {name}", { name: waits }) : ""]
      : w.is === "yes" ? [whenText(e), by ? tr("{name}: yes", { name: by }) : ""]
      : w.is === "no" ? [by ? tr("{name}: no", { name: by }) : "", tr("Stays as planned, {when}", { when: whenText(e).replace(" · ", " ") })]
      : w.is === "passed" ? [tr("Stays as planned, {when}", { when: whenText(e).replace(" · ", " ") })]
      : [whenText(e)];
    return [{ id: p.id, title: e.title, text: text.filter(Boolean).join(" · "), href: `/app/calendar?date=${isoFromMs(e.start)}`, tells: !!asked?.why, untold: !p.ask && (sp?.members.length ?? 0) > 1 }];
  });
  // Nobody reads why in the app: one tap says it in the chat they have anyway.
  const isTold = plans.some((p) => p.tells), others = [...new Set(s.spaces.filter((x) => x.kind !== "personal").flatMap((x) => x.members.filter((m) => m.id !== ME).map((m) => m.name)))];
  const tell = () => { haptic("tap"); void sayInChat(tr("My battery is low today, so I’m taking it slow. I’m looking forward to our next time together."), () => showToast({ body: tr("Copied. Paste it in your chat.") })); };
  const untold = plans.find((p) => p.untold);
  return (
    <VStack gap={3}>
      {(low.tasks.length > 0 || plans.length > 0 || low.sleep) && (
        <List density="compact">
          {low.tasks.length > 0 && <ListItem startContent={<Icon icon={glyph("checkCircle")} color="secondary" />} label={<Text weight="medium" textWrap="pretty">{trn(low.tasks.length, "{n} task moved", "{n} tasks moved")}</Text>} description={metaLine(dayText(low.tasks[0].to, low.day))} />}
          {plans.map((p) => <ListItem key={p.id} href={p.href} startContent={<Icon icon={glyph("calendar")} color="secondary" />} label={<Text weight="medium" textWrap="pretty">{p.title}</Text>} description={metaLine(p.text)} />)}
          {low.sleep && <ListItem startContent={<Icon icon={glyph("moon")} color="secondary" />} label={<Text weight="medium">{tr("Your sleep is kept free")}</Text>} description={metaLine(whenText(low.sleep))} />}
        </List>
      )}
      <HStack gap={2} wrap="wrap">
        <Button variant="secondary" label={tr("Undo")} icon={<Icon icon={glyph("undo")} />} onClick={onUndo} />
        {untold ? <Button variant="ghost" label={tr("Share the plan")} icon={<Icon icon={glyph("share")} />} onClick={() => openPlanCard(untold.id)} />
          : !isTold && others.length > 0 && <Button variant="ghost" label={others.length === 1 ? tr("Tell {name}", { name: others[0] }) : tr("Tell someone")} icon={<Icon icon={glyph("share")} />} onClick={tell} />}
      </HStack>
    </VStack>
  );
}

export function LowBattery({ s, now }: { s: State; now: number }) {
  const who = logOwner(s), low = useLowDay(who, now), today = isoFromMs(now);
  const [isOpen, setOpen] = useState(false);
  const [level, setLevel] = useState(LOW);
  const showToast = useToast();
  const phase = low ? "done" : isOpen ? "offer" : "idle";
  // Where the keyboard and the screen reader go on, and a card that reaches below the screen comes up. Only after a tap.
  const title = useRef<HTMLElement>(null), pill = useRef<HTMLButtonElement>(null), card = useRef<HTMLDivElement>(null), tapped = useRef(false);
  useEffect(() => {
    if (!tapped.current) return;
    tapped.current = false;
    (phase === "idle" ? pill.current : title.current)?.focus({ preventScroll: true });
    if (phase !== "offer") return;
    const calm = prefersReducedMotion(), t = setTimeout(() => card.current?.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" }), calm ? 0 : 420);
    return () => clearTimeout(t);
  }, [phase]);
  const go = (then: () => void) => { tapped.current = true; then(); };

  const open = () => go(() => { haptic("tap"); countWave1("low_battery_proposed"); setOpen(true); });
  const close = () => go(() => { haptic("soft"); setOpen(false); setLevel(LOW); });
  const yes = (d: LowDay) => go(() => { noteLow(who, d); setOpen(false); haptic("success"); countWave1("low_battery_accepted"); });
  const undo = () => go(() => {
    if (!low) return;
    putBack(low); dropLow(); setLevel(LOW); haptic("soft");
    showToast({ body: tr("Back as it was"), uniqueID: "undo" });
  });

  const isLight = phase === "offer" && !hasMore(lighterDay(s, now));
  const words = phase === "done" ? { title: tr("Low-battery day"), text: low && (low.tasks.length || low.plans.length) ? tr("Rest well. Moved isn’t missed, and your streaks stay.") : tr("Rest well. Your streaks stay.") }
    : { title: isLight ? tr("Your day is light already") : tr("A lighter day"), text: isLight ? tr("Nothing here needs you today.") : tr("Nothing changes until you say yes.") };
  return (
    <>
      <Fold>{phase === "idle" && <HStack><Button ref={pill} variant="secondary" label={tr("Low battery today")} icon={<Icon icon={glyph("battery")} />} onClick={open} aria-expanded={false} data-testid="low-battery" /></HStack>}</Fold>
      <Fold>
        {phase !== "idle" && (
          <Card padding={4} elevation={phase === "done" ? "low" : "med"} data-testid="low-card" data-phase={phase} ref={card} className="low-card">
            <Reflow isOpen>
              <VStack gap={4}>
                <HStack gap={3} vAlign="center">
                  <Battery level={phase === "done" ? FULL : level} />
                  <StackItem size="fill">
                    <Swap id={words.title}>
                      <VStack gap={0.5}>
                        <Text type="large" weight="semibold" textWrap="pretty" ref={title} tabIndex={-1} className="asked-name">{words.title}</Text>
                        <Text type="supporting" color="secondary" textWrap="pretty">{words.text}</Text>
                      </VStack>
                    </Swap>
                  </StackItem>
                </HStack>
                <Swap id={phase}>{low ? <Lightened s={s} low={low} now={now} onUndo={undo} /> : <Offer s={s} now={now} today={today} onLevel={setLevel} onYes={yes} onNo={close} />}</Swap>
              </VStack>
            </Reflow>
          </Card>
        )}
      </Fold>
    </>
  );
}
