"use client";
import { OFFER } from "@/lib/domain/offer";
import { peopleCount, splitWays } from "@/lib/counts";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useGlide } from "@/components/ui/Glide";
import { SlidingPill } from "@/components/ui/SlidingPill";
import { GlideCard } from "@/components/ui/GlideCard";
import { Swap } from "@/components/ui/Swap";
import { AlertDialog } from "@/components/ui/AlertDialog";
import { AvatarGroup } from "@astryxdesign/core/AvatarGroup";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Collapsible } from "@astryxdesign/core/Collapsible";
import { DateInput } from "@astryxdesign/core/DateInput";
import { TimeInput } from "@astryxdesign/core/TimeInput";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { List, ListItem } from "@astryxdesign/core/List";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Selector } from "@astryxdesign/core/Selector";
import { Skeleton } from "@astryxdesign/core/Skeleton";
import { Tab, TabList } from "@astryxdesign/core/TabList";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { AccountSection } from "@/components/app/AccountSection";
import { SplitBillButton } from "@/components/app/add/SplitBillButton";
import { useAdd } from "@/components/app/add/AddSheet";
import { SpaceBadge } from "@/components/app/SpaceBadge";
import { ProStatusLine } from "@/components/app/ProStatusLine";
import { ListHistory } from "@/components/app/ListWho";
import { BuyAgain } from "@/components/app/add/BuyAgain";
import { BackLink } from "@/components/ui/BackLink";
import { Face } from "@/components/ui/Face";
import { metaLine } from "@/components/ui/MetaLine";
import { PlusTick } from "@/components/ui/PlusTick";
import { RollingNumber } from "@/components/ui/RollingNumber";
import { glyph } from "@/components/ui/glyph";
import { SectionHeader, useShopMenu, useShopRows, useTaskMenu, useTaskRows, useUndoToast } from "@/components/ui/kit";
import { HoldMenu, MoreButton, holdKey, swipeFor, type ItemAction } from "@/components/ui/ItemMenu";
import { celebrate } from "@/lib/celebrate";
import { isNewFor } from "@/lib/domain/taskDetails";
import { markTasksSeen, useTasksSeenAt } from "@/lib/seenTasks";
import { listKey } from "@/lib/seenLists";
import type { ReplayItem } from "@/lib/domain/replay";
import { useListReplay } from "@/components/app/useListReplay";
import { formatLocale, tr, trc, trn } from "@/lib/i18n";
import { byWhen, plansDuring } from "@/lib/plan";
import { noteClash } from "@/lib/clashSeen";
import { SharePlanButton } from "@/components/app/SharePlanButton";
import { SharePollResult } from "@/components/app/SharePollResult";
import { InvitePoll } from "@/components/app/InvitePoll";
import { downloadPlanIcs, savedCopy } from "@/lib/calendarFile";
import { atLocal, clockFormat, fmtDayShort, fmtTime, fmtTimeRange, hhmmFromMs, isoFromMs, stampParts, todayISO } from "@/lib/dates";
import { InviteCard } from "@/components/app/InviteCard";
import { hueFor } from "@/components/ui/spaceHue";
import { formatMoney, type Currency, type SettlementRecord } from "@/lib/domain/money";
import { billOf } from "@/lib/domain/bill";
import { newestFirst, standing } from "@/lib/domain/costs";
import { openReceipt } from "@/lib/receipt";
import { COSTS_TOGETHER } from "@/lib/domain/costsTogether";
import { HoursCard } from "@/components/app/costs/HoursCard";
import { PlanCostCard } from "@/components/app/costs/PlanCost";
import { BALANCE_SCOPE, nameList } from "@/lib/costsText";
import { useSpacePro } from "@/lib/todayPro";
import { useIntoBasket } from "@/lib/useIntoBasket";
import { useShowJustAdded } from "@/lib/justAdded";
import { remindOf, resting } from "@/lib/domain/remind";
import { RemindersDoor } from "@/components/app/remind/RemindersDoor";
import { sendNudge } from "@/lib/nudge";
import { mayActFor, othersHere } from "@/lib/people";
import { nudgeText, payBackText } from "@/lib/shareText";
import { BudgetGlance } from "@/components/app/budget/BudgetGlance";
import { CostsSummary } from "@/components/app/costs/CostsSummary";
import { memberCap } from "@/lib/domain/entitlements";
import { pollState, type PollState } from "@/lib/domain/pollLoop";
import { votesHidden } from "@/lib/domain/pollEdit";
import { billingEnv } from "@/lib/billing";
import { useHasPro } from "@/lib/pro";
import { OnlyHere } from "@/components/app/OnlyHere";
import { TrialLine } from "@/components/app/ProExperiment";
import { wasSigningIn } from "@/lib/codeSent";
import { ActionError, actions, getState, isPlanOf, memberName, memberRemovalBlock, spaceById, spaceMemberCap, useAppState, ME, type Expense, type Poll, type PollOption, type ShopItem, type Space, type State, type Task } from "@/lib/store";
import { useAccount } from "@/lib/cloud/auth";
import { createInviteLink, InviteError, useSyncStatus } from "@/lib/cloud/sync";
import { withInviteNames } from "@/lib/domain/inviteLink";
import { inviteMessage } from "@/lib/inviteText";
import { cloudEnabled } from "@/lib/cloud/client";
import { haptic, isOn, prefersReducedMotion, usePrefs, weekStartDay, type Feature } from "@/lib/prefs";
import { useToast } from "@/components/ui/toast";
import { withMark } from "@/components/ui/MomentMark";
import { momentFeel } from "@/lib/moments";
import { asDate, asTime } from "@/components/ui/dateTypes";
import { MAX_POLL_OPTIONS, timeLength } from "@/lib/domain/pollSuggest";
import { spaceLabel } from "@/lib/spaceName";
import { holdConsent } from "@/lib/posthog";
import { offerPro } from "@/lib/proTriggers";
import { useProLine } from "@/lib/proSpaces";
import { downloadSpace } from "@/lib/spaceExport";
import { MEALS } from "@/lib/domain/mealFlag";
import { MealsDoor } from "@/components/app/meals/MealsDoor";

type TabKey = "shopping" | "tasks" | "polls" | "money" | "notes" | "people";
const TAB_ICON = { shopping: "cart", tasks: "checkCircle", polls: "poll", money: "wallet", notes: "note", people: "users" } as const;

export default function SpacePage() {
  return (
    <Suspense fallback={<Skeleton height={320} />}>
      <SpaceRouter />
    </Suspense>
  );
}

function SpaceRouter() {
  const params = useSearchParams();
  const id = params.get("id");
  // Pages stay alive between visits: remount when a link targets another space. Another tab of
  // the same space is a change on this page, not a new one (see `requested` below).
  return <SpaceInner key={id} id={id} requested={params.get("tab") as TabKey | null} />;
}

const nameOf = (s: State, id: string) => (id === ME ? trc("person", "You") : memberName(s, id));

function SpaceInner({ id, requested }: { id: string | null; requested: TabKey | null }) {
  const s = useAppState()!;
  const sp = spaceById(s, id);
  const isShared = !!sp && sp.kind !== "personal";
  const count = (n: number) => (n ? <Badge label={String(n)} /> : undefined);
  const prefs = usePrefs();
  const all: { k: TabKey; label: string; end?: React.ReactNode; feature?: Feature }[] = sp
    ? [
        { k: "shopping", label: trc("tab", "Shopping"), feature: "shopping", end: count(s.shopping.filter((x) => x.spaceId === sp.id && !x.done).length) },
        { k: "tasks", label: trc("tab", "Tasks"), end: count(s.tasks.filter((x) => x.spaceId === sp.id && !x.done && !resting(x, todayISO())).length) },
        ...(isShared ? [{ k: "polls" as TabKey, label: tr("Polls"), feature: "polls" as Feature, end: count(s.polls.filter((p) => p.spaceId === sp.id && !p.confirmedOptionId).length) }] : []),
        // Costs are free for everyone, also for one person on their own (WCW-216).
        { k: "money", label: tr("Costs"), feature: "expenses" },
        { k: "notes", label: tr("Notes"), feature: "notes" },
        ...(isShared ? [{ k: "people" as TabKey, label: tr("People") }] : []),
      ]
    : [];
  // Settings → Features hides modules this person doesn't use; their data stays.
  const tabs = all.filter((t) => !t.feature || isOn(prefs, t.feature));
  const preferred: TabKey = sp?.kind === "friends" ? "polls" : "shopping";
  const fallback: TabKey = tabs.some((t) => t.k === preferred) ? preferred : "tasks";
  const wanted = requested && tabs.some((t) => t.k === requested) ? requested : fallback;
  const [tab, setTab] = useState<TabKey>(wanted);
  // A link to another tab opens it here. Tapping a tab writes it in the address too, so that
  // lands here as well, already done. It used to rebuild the whole page on every tap: the tab
  // pill was cut off mid-way and the space's badge blurred (WCW-219).
  const [asked, setAsked] = useState(requested);
  if (asked !== requested) {
    setAsked(requested);
    setTab(wanted);
  }
  // Which side the next tab's content comes in from: the side of the tab that was tapped.
  const at = tabs.findIndex((t) => t.k === tab);
  const [side, setSide] = useState<{ at: number; from: "start" | "end" | null }>({ at, from: null });
  if (side.at !== at) setSide({ at, from: at > side.at ? "end" : "start" });
  // Added from the + sheet: the new cost or note is brought into view and tinted once (WCW-216).
  useShowJustAdded();

  if (!sp) {
    return (
      <Card variant="muted">
        <EmptyState title={tr("This space isn’t on this device")} description={tr("It may have been deleted, or it lives on another phone.")} actions={<Button label={tr("All spaces")} href="/app/spaces" variant="primary" />} />
      </Card>
    );
  }
  return (
    <VStack gap={5}>
      <VStack gap={2}>
        <VStack gap={0}>
          <BackLink />
          <VStack gap={3}>
            {/* The badge stands where it stood in the list you came from, and travels here. */}
            <HStack gap={3} vAlign="center">
              <SpaceBadge space={sp} large />
              <Heading level={1} type="display-3" textWrap="balance" className="page-head-main">{spaceLabel(sp)}</Heading>
            </HStack>
            {/* Who is in it and the way to a time together, on one line: the lists are what people open a space for (WCW-220, WCW-226). */}
            <HStack gap={2} vAlign="center" justify="between" wrap="wrap">
              <HStack gap={2} vAlign="center">
                {isShared && <AvatarGroup size="sm" className="few-faces">{sp.members.slice(0, 4).map((m) => <Face key={m.id} s={s} id={m.id} />)}</AvatarGroup>}
                <Text color="secondary">{isShared ? peopleCount(sp.members.length) : tr("Only you")}</Text>
              </HStack>
              {isShared && sp.members.length > 1 && (
                <span className="space-findtime no-shrink">
                  <Button variant="secondary" size="lg" label={tr("Find time")} icon={<Icon icon={glyph("calendarCheck")} />} href="/app/find-time" onClick={() => actions.setActiveSpace(sp.id)} />
                </span>
              )}
            </HStack>
          </VStack>
        </VStack>
        {isShared && <TrialLine spaceId={sp.id} />}
      </VStack>

      {MEALS && isShared && <MealsDoor s={s} sp={sp} />}

      {/* Every tab with its name, all on one screen; the open one's pill slides over (WCW-226, shell.css). */}
      <div className="space-tabs">
        <SlidingPill at={tab} of=".astryx-tab[data-selected]" />
        <TabList size="lg" value={tab} onChange={(v) => { if (v !== tab) haptic("tap"); setTab(v as TabKey); window.history.replaceState(null, "", `/app/space?id=${sp.id}&tab=${v}`); }} overflow="scroll" edge="outset">
          {tabs.map((t) => <Tab key={t.k} value={t.k} label={t.label} icon={<Icon icon={glyph(TAB_ICON[t.k])} />} endContent={t.end} />)}
        </TabList>
      </div>

      <VStack key={tab} gap={4} role="tabpanel" aria-label={tabs[at]?.label} className="tab-content" data-from={side.from ?? undefined}>
        {tab === "shopping" && <Shopping s={s} sp={sp} />}
        {tab === "tasks" && <Tasks s={s} sp={sp} />}
        {tab === "polls" && <Polls s={s} sp={sp} />}
        {tab === "money" && <Money s={s} sp={sp} />}
        {tab === "notes" && <Notes s={s} sp={sp} />}
        {tab === "people" && <People sp={sp} />}
      </VStack>
    </VStack>
  );
}

/** Type and press Enter (or +): stays focused, so you can add several in a row. */
function QuickAdd({ label, placeholder, onAdd, description }: { label: string; placeholder: string; onAdd: (v: string) => void; description?: string }) {
  const [v, setV] = useState("");
  const [added, setAdded] = useState(0);
  const submit = () => { if (v.trim()) { onAdd(v); setV(""); setAdded((n) => n + 1); } };
  return (
    <HStack gap={2} vAlign="end">
      <TextInput label={label} isLabelHidden placeholder={placeholder} value={v} onChange={setV} onEnter={submit} enterKeyHint="done" width="100%" description={description} />
      <span className="no-shrink"><IconButton size="lg" label={label} variant="primary" icon={<PlusTick added={added} />} onClick={submit} /></span>
    </HStack>
  );
}

// Counted phrases, read when the line is written so they follow the app's language (WCW-099).
const SHOP_VERBS = {
  done: (n: number) => trn(n, "{n} bought", "{n} bought"),
  added: (n: number) => trn(n, "{n} added", "{n} added"),
  undone: (n: number) => trn(n, "{n} back on the list", "{n} back on the list"),
  removed: (n: number) => trn(n, "{n} removed", "{n} removed"),
};
const TASK_VERBS = {
  done: (n: number) => trn(n, "{n} done", "{n} done"),
  added: (n: number) => trn(n, "{n} added", "{n} added"),
  undone: (n: number) => trn(n, "{n} reopened", "{n} reopened"),
  removed: (n: number) => trn(n, "{n} removed", "{n} removed"),
};

function Shopping({ s, sp }: { s: State; sp: Space }) {
  const row = useShopRows(s);
  const menu = useShopMenu();
  const undo = useUndoToast();
  const items = useMemo(() => s.shopping.filter((x) => x.spaceId === sp.id), [s.shopping, sp.id]);
  const ghost = useCallback((g: ReplayItem): ShopItem => ({ ...g, spaceId: sp.id, createdAt: 0 }), [sp.id]);
  // What someone else bought or added since you last looked plays first (WCW-078).
  const { open, done: bought, line, lineRef, animatedLayout } = useListReplay(listKey(sp.id, "shopping"), items, ghost, SHOP_VERBS);
  // What you tick flies into the basket, and is counted as it lands (WCW-255).
  const basket = useRef<HTMLSpanElement>(null);
  const inBasket = useIntoBasket(bought, basket);
  return (
    <>
      <QuickAdd label={tr("Add shopping items")} placeholder={tr("2 milk, bread, eggs…")} onAdd={(v) => actions.addShopping(sp.id, v.split(","))} />
      <BuyAgain rows={1} spaceId={sp.id} onList={items.map((x) => x.title)} onPick={(t) => actions.addShopping(sp.id, [t])} />
      {line && <Text ref={lineRef} type="supporting" color="secondary" role="status">{tr("Since you last looked: {changes}", { changes: line })}</Text>}
      <Swap id={open.length ? "list" : "empty"}>
      {open.length === 0 ? (
        <Card variant="muted"><EmptyState isCompact title={tr("Nothing to buy yet")} description={tr("Type it above. “Milk, eggs, limes” adds all three.")} actions={items.length === 0 ? <Button variant="secondary" label={tr("Try it: milk, bread, eggs")} onClick={() => actions.addShopping(sp.id, [tr("Milk"), tr("Bread"), tr("Eggs")])} /> : undefined} /></Card>
      ) : (
        <GlideCard padding={0}><HoldMenu {...menu}><List hasDividers animatedLayout={animatedLayout}>{open.map(row)}</List></HoldMenu></GlideCard>
      )}
      </Swap>
      <Swap id={bought.length ? "some" : "none"}>{bought.length > 0 && (
        <VStack gap={4}>
          <SectionHeader
            title={<span ref={basket}><RollingNumber value={tr("In the basket · {n}", { n: inBasket })} /></span>}
            action={<Button variant="ghost" label={tr("Clear")} onClick={() => { actions.clearBought(sp.id); undo(trn(bought.length, "Cleared {n} bought item", "Cleared {n} bought items"), () => bought.forEach((x) => actions.restore("shopping", x))); }} />}
          />
          <GlideCard padding={0} variant="muted"><HoldMenu {...menu}><List hasDividers animatedLayout={animatedLayout}>{bought.map(row)}</List></HoldMenu></GlideCard>
        </VStack>
      )}</Swap>
      <ListHistory s={s} spaceId={sp.id} list="shopping" />
    </>
  );
}

function Tasks({ s, sp }: { s: State; sp: Space }) {
  const row = useTaskRows(s, false);
  const menu = useTaskMenu();
  const seenAt = useTasksSeenAt();
  // Seen once you leave the list: the "New for you" marks stay while you read them.
  useEffect(() => {
    const away = () => { if (document.visibilityState === "hidden") markTasksSeen(); };
    document.addEventListener("visibilitychange", away);
    const leave = () => markTasksSeen();
    window.addEventListener("pagehide", leave);
    return () => { document.removeEventListener("visibilitychange", away); window.removeEventListener("pagehide", leave); markTasksSeen(); };
  }, []);
  // A long-term reminder joins the list when its time comes; until then it is behind the door below (WCW-224).
  const today = todayISO();
  const all = useMemo(() => s.tasks.filter((t) => t.spaceId === sp.id).map((t): Task & { quiet?: boolean } => (resting(t, today) ? { ...t, quiet: true } : t)).sort(byWhen), [s.tasks, sp.id, today]);
  const reminders = s.tasks.filter((t) => t.spaceId === sp.id && remindOf(t));
  const ghost = useCallback((g: ReplayItem): Task => ({ ...g, spaceId: sp.id, createdAt: 0 }), [sp.id]);
  // What someone else finished or added since you last looked plays first (WCW-078).
  const { open: rows, done, line, lineRef, animatedLayout } = useListReplay<Task & { quiet?: boolean }>(listKey(sp.id, "tasks"), all, ghost, TASK_VERBS, byWhen);
  // Filtered last: a reminder you tick waits its beat here, ticked, before it rests until next year (WCW-219).
  const open = rows.filter((t) => !t.quiet);
  const fresh = open.filter((t) => isNewFor(t, ME, seenAt)).length;
  return (
    <>
      <QuickAdd label={tr("Add task")} placeholder={tr("New task")} onAdd={(v) => actions.addTask(sp.id, v)} />
      {line && <Text ref={lineRef} type="supporting" color="secondary" role="status">{tr("Since you last looked: {changes}", { changes: line })}</Text>}
      {fresh > 0 && <Text type="supporting" color="secondary">{fresh === 1 ? tr("One to-do was added for you since you last looked. Tap it for the details.") : trn(fresh, "{n} to-do was added for you since you last looked. Tap one for the details.", "{n} to-dos were added for you since you last looked. Tap one for the details.")}</Text>}
      <Swap id={open.length ? "list" : "empty"}>
      {open.length === 0 ? (
        <Card variant="muted"><EmptyState isCompact title={tr("Nothing on anyone’s plate")} description={tr("Tick one when it’s done. Swipe left to delete, right to edit.")} actions={all.every((t) => t.quiet) ? <Button variant="secondary" label={tr("Try it: take the bins out")} onClick={() => actions.addTask(sp.id, tr("Take the bins out"))} /> : undefined} /></Card>
      ) : (
        <GlideCard padding={0}><HoldMenu {...menu}><List hasDividers animatedLayout={animatedLayout}>{open.map(row)}</List></HoldMenu></GlideCard>
      )}
      </Swap>
      <Swap id={done.length ? "some" : "none"}>{done.length > 0 && (
        <VStack gap={4}>
          <SectionHeader title={<RollingNumber value={tr("Done · {n}", { n: done.length })} />} />
          <GlideCard padding={0} variant="muted"><HoldMenu {...menu}><List hasDividers animatedLayout={animatedLayout}>{done.map(row)}</List></HoldMenu></GlideCard>
        </VStack>
      )}</Swap>
      <RemindersDoor tasks={reminders} onOpen={() => { if (s.activeSpaceId && s.activeSpaceId !== sp.id) actions.setActiveSpace(sp.id); }} />
      <ListHistory s={s} spaceId={sp.id} list="tasks" />
    </>
  );
}

function Polls({ s, sp }: { s: State; sp: Space }) {
  const add = useAdd();
  const undo = useUndoToast();
  const polls = s.polls.filter((p) => p.spaceId === sp.id);
  // Yours, and those of names who haven't joined: who has, votes on their own phone (WCW-252).
  const voters = sp.members.filter((m) => mayActFor(sp, m.id));
  const [votingAs, setVoter] = useState(ME);
  const voter = voters.some((m) => m.id === votingAs) ? votingAs : ME; // they may join while this is open
  // Only the poll confirmed in this visit gets the "it's decided" moment, not every decided poll on load.
  const [justWon, setJustWon] = useState<string | null>(null);
  // Closing a poll is asked once when it would surprise somebody: votes still to come, or a plan at that time already (WCW-248).
  const [closing, setClosing] = useState<{ p: Poll; o: PollOption; words: string; isOver: boolean; at: DOMRect } | null>(null);
  const pickOf = (id: string) => { const p = getState().polls.find((x) => x.id === id); return p?.options.find((x) => x.id === p.confirmedOptionId); };
  const close = (p: Poll, o: PollOption, at: DOMRect) => {
    // Somebody was faster while the question stood open: their choice counts, and it isn't ours to undo (WCW-251).
    if (!actions.confirmPoll(p.id, o.id)) {
      const theirs = pickOf(p.id);
      if (theirs) undo(tr("Decided: {answer}", { answer: theirs.label }));
      return;
    }
    const plan = getState().events.find((e) => isPlanOf(e, p));
    if (plan) noteClash(plan, o.votes);
    setJustWon(p.id);
    celebrate(at);
    undo(tr("Poll closed: {option}", { option: o.label }), () => { if (pickOf(p.id)?.id === o.id) actions.reopenPoll(p.id, true); setJustWon(null); });
  };
  const askToClose = (p: Poll, o: PollOption, st: PollState, at: DOMRect) => {
    const booked = o.start && o.end ? plansDuring(s, p.spaceId, o.start, o.end).find((e) => !isPlanOf(e, p)) : undefined;
    const missing = !st.closed && st.notVoted.length > 0;
    if (!missing && !booked) return close(p, o, at);
    const words = [
      missing ? tr("{n} of {total} voted.", { n: sp.members.length - st.notVoted.length, total: sp.members.length }) : "",
      booked ? tr("There’s already a plan then: {title}, {time}.", { title: booked.title, time: fmtTimeRange(booked.start, booked.end) }) : "",
      o.start ? tr("It goes into the calendar. You can open the poll again later.") : tr("You can open the poll again later."),
    ].filter(Boolean).join(" ");
    setClosing({ p, o, words, isOver: st.closed, at });
  };
  const reopen = (p: Poll) => {
    const plan = s.events.some((e) => isPlanOf(e, p));
    const back = actions.reopenPoll(p.id);
    setJustWon(null);
    if (back) undo(plan ? tr("The poll is open again. Its plan left the calendar.") : tr("The poll is open again."), back);
  };
  const pollActions = (p: Poll): ItemAction[] => [
    p.confirmedOptionId
      ? { id: "reopen", label: tr("Open the poll again"), short: tr("Open again"), icon: "undo", onSelect: () => reopen(p) }
      : { id: "edit", label: tr("Edit"), icon: "pencil", onSelect: () => add("poll", { pollId: p.id }) },
    { id: "delete", label: tr("Delete poll"), short: tr("Delete"), icon: "trash", isDestructive: true, onSelect: () => { actions.deletePoll(p.id); undo(tr("Poll deleted"), () => actions.restore("polls", p)); } },
  ];
  return (
    <>
      {/* Same add as every other tab (WCW-069): type the question here, the poll sheet opens with it. */}
      <QuickAdd label={tr("Ask a question")} placeholder={tr("Where should we eat?")} onAdd={(v) => add("poll", { spaceId: sp.id, inSpace: true, title: v.trim() })} />
      {voters.length > 1 && polls.length > 0 && (
        <HStack gap={3} vAlign="center" wrap="wrap">
          <Text color="secondary" aria-hidden>{tr("Voting as")}</Text>
          <Selector label={tr("Voting as")} isLabelHidden value={voter} onChange={(v) => v && setVoter(v)} options={voters.map((m) => ({ value: m.id, label: nameOf(s, m.id) }))} presentation="adaptive" variant="secondary" />
        </HStack>
      )}
      {polls.length === 0 && (
        <Card variant="muted"><EmptyState isCompact title={tr("No polls yet")} description={tr("Ask anything, or pick dates from Find time: date polls turn into plans.")} actions={<Button variant="secondary" label={tr("Try it: where should we eat?")} onClick={() => add("poll", { spaceId: sp.id, inSpace: true, title: tr("Where should we eat on Friday?") })} />} /></Card>
      )}
      {polls.map((p) => {
        const st = pollState(p, sp.members.map((m) => m.id), todayISO());
        // Hidden poll (WCW-069): until you vote, no names, counts, bars or leader.
        const veiled = votesHidden(p, ME, todayISO());
        const total = veiled ? 0 : st.total;
        const decided = !!p.confirmedOptionId;
        const closesOn = p.deadline ? fmtDayShort(atLocal(p.deadline, "12:00")) : undefined;
        // Only somebody who can open the poll here: the nudge leads into the app. The others vote with the invite's link (WCW-252).
        const here = othersHere(sp, cloudEnabled);
        const toNudge = st.notVoted.filter((id) => here.has(id));
        const nudging = !decided && !veiled && toNudge.length > 0;
        const leaders = decided || veiled ? [] : p.options.filter((o) => st.leaders.includes(o.id));
        const winnerLabel = p.options.find((o) => o.id === st.winner)?.label;
        return (
          <InviteCard
            key={p.id}
            seed={p.id}
            from={spaceLabel(sp)}
            hue={hueFor(sp.kind)}
            stamp={pollStamp(p)}
            title={p.question}
            // What it was closed with, not what has the most votes: another answer may have as many, or more by now (WCW-251).
            when={p.options.find((o) => o.id === p.confirmedOptionId)?.label}
            isDecided={decided}
            aside={<MoreButton label={tr("More for “{title}”", { title: p.question })} actions={pollActions(p)} />}
            // The stamp already says when voting closes; the line keeps to the votes, with the menu at its end.
            note={veiled ? tr("Votes hidden until you vote") : !decided && st.closed ? trn(total, "{n} vote · voting closed", "{n} votes · voting closed") : trn(total, "{n} vote", "{n} votes")}
          >
            <VStack gap={3}>
              {!decided && st.closed && (
                <Banner
                  status={st.winner ? "success" : "warning"}
                  title={st.winner ? tr("Time to decide: “{option}” has the most votes", { option: winnerLabel ?? "" }) : st.leaders.length > 1 ? tr("Time to decide: it’s a tie") : tr("Voting has closed with no votes")}
                  description={st.winner ? tr("Close the poll below to settle it for everyone.") : st.leaders.length > 1 ? tr("Pick one of the tied options below.") : nudging ? tr("Nudge people below, or delete the poll.") : tr("You can delete it and make a new one.")}
                />
              )}
              {p.options.map((o) => {
                const mine = o.votes.includes(voter);
                const win = p.confirmedOptionId === o.id;
                return (
                  <VStack key={o.id} gap={2}>
                    <Card variant={win ? "green" : mine ? "purple" : "muted"} padding={3} className={win && justWon === p.id ? "poll-won" : undefined}>
                      <VStack gap={2}>
                        <HStack justify="between" vAlign="center" gap={2}>
                          {decided ? (
                            // A decided poll is a result, not a form: no greyed-out checkboxes, the pick reads at full strength.
                            <HStack gap={2} vAlign="center">
                              {win && <Icon icon={glyph("checkCircle")} color="success" />}
                              <VStack gap={0}>
                                <Text weight={win ? "semibold" : undefined} type={win ? undefined : "supporting"}>{o.label}</Text>
                                {o.votes.length > 0 && <Text type="supporting">{o.votes.map((v) => (v === ME ? trc("person", "you") : memberName(s, v))).join(", ")}</Text>}
                              </VStack>
                            </HStack>
                          ) : (
                            <CheckboxInput
                              label={o.label}
                              description={!veiled && o.votes.length > 0 ? o.votes.map((v) => (v === ME ? trc("person", "you") : memberName(s, v))).join(", ") : undefined}
                              value={mine}
                              onChange={(on) => { if (on !== o.votes.includes(voter)) { if (on) haptic("tap"); actions.toggleVote(p.id, o.id, voter); } }}
                            />
                          )}
                          {total > 0 && <Text weight="semibold" hasTabularNumbers><RollingNumber value={String(o.votes.length)} /></Text>}
                        </HStack>
                        {/* No votes yet: plain rows. Bars only once there is something to compare. */}
                        {total > 0 && <ProgressBar label={tr("Votes for {option}", { option: o.label })} isLabelHidden value={(o.votes.length / total) * 100} variant={win ? "success" : "accent"} />}
                      </VStack>
                    </Card>
                  </VStack>
                );
              })}
              {!decided && <SuggestAnswer key={`${p.id}:${voter}`} p={p} voter={voter} />}
              {/* One action row under the whole list (WCW-069): Close poll, then Nudge. Nothing to do, no row. */}
              {(leaders.length > 0 || nudging || (!decided && !st.closed)) && (
              <HStack gap={2} vAlign="center" wrap="wrap">
                {leaders.map((o) => (
                  <Button
                    key={o.id}
                    variant="primary"
                    size="md"
                    // A time goes into the calendar: the icon says so, the label stays short enough for 320 px in every language.
                    label={leaders.length > 1 ? tr("Choose “{option}”", { option: o.label }) : tr("Close poll")}
                    icon={o.start ? <Icon icon={glyph("calendar")} /> : undefined}
                    onClick={(e) => askToClose(p, o, st, e.currentTarget.getBoundingClientRect())}
                  />
                ))}
                {nudging && (
                  <Button
                    variant="secondary"
                    label={toNudge.length === 1 ? tr("Nudge {name}", { name: nameOf(s, toNudge[0]) }) : trn(toNudge.length, "Nudge {n} who hasn’t voted", "Nudge {n} who haven’t voted")}
                    icon={<Icon icon={glyph("share")} />}
                    onClick={async () => {
                      const text = nudgeText(p.question, toNudge.map((id) => nameOf(s, id)), closesOn, st.closed);
                      undo(await sendNudge(text));
                    }}
                  />
                )}
                {/* WCW-153: the poll as a card with its vote link; people without the app vote by name. */}
                {!decided && !st.closed && <InvitePoll s={s} poll={p} variant={leaders.length || nudging ? "secondary" : "primary"} />}
              </HStack>
              )}
              {/* WCW-146: a decided poll shows its result as a mini card; a tap opens it to share. */}
              {decided && <SharePollResult s={s} poll={p} />}
              {p.eventId && (() => {
                const ev = s.events.find((x) => x.id === p.eventId);
                return (
                  <HStack gap={2} wrap="wrap" className="btn-wrap">
                    {ev && <SharePlanButton event={ev} variant="primary" />}
                    {ev && <Button variant="secondary" label={tr("Save to your calendar app")} icon={<Icon icon={glyph("download")} />} onClick={() => { downloadPlanIcs(ev); undo(savedCopy()); }} />}
                    <Button variant="ghost" label={tr("See it in the calendar")} href="/app/calendar" />
                  </HStack>
                );
              })()}

            </VStack>
          </InviteCard>
        );
      })}
      <AlertDialog
        isOpen={!!closing}
        onOpenChange={(o) => !o && setClosing(null)}
        // After its closing date voting is over by itself: then it asks about the choice alone (WCW-251).
        title={closing?.isOver ? tr("Choose “{option}”?", { option: closing.o.label }) : tr("Choose “{option}” and close voting?", { option: closing?.o.label ?? "" })}
        description={closing?.words ?? ""}
        actionLabel={tr("Close poll")}
        actionVariant="primary"
        onAction={() => { if (closing) close(closing.p, closing.o, closing.at); setClosing(null); }}
      />
    </>
  );
}

/**
 * Anyone can add an answer to an open poll (WCW-145): another place, another idea, or on a
 * date poll another time. Whoever adds it votes for it, so their name shows on it.
 */
function SuggestAnswer({ p, voter }: { p: Poll; voter: string }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const len = timeLength(p);
  // Starts filled with the day after the last time offered, at its hour: a real new time, not one already there.
  const last = p.options.reduce<number | undefined>((m, o) => (o.start !== undefined && (m === undefined || o.start > m) ? o.start : m), undefined);
  const [day, setDay] = useState(() => (last !== undefined ? isoFromMs(last + 86_400_000) : todayISO()));
  const [from, setFrom] = useState(() => (last !== undefined ? hhmmFromMs(last) : "18:00"));
  const [err, setErr] = useState("");
  if (p.options.length >= MAX_POLL_OPTIONS) return null;
  const close = () => { setOpen(false); setText(""); setErr(""); };
  const submit = () => {
    const before = p;
    let time: { start: number; end: number } | undefined;
    let label = text;
    if (len) {
      const start = atLocal(day, from);
      time = { start, end: start + len };
      label = `${fmtDayShort(start)} ${fmtTimeRange(start, start + len)}`;
    }
    if (!label.trim()) return setErr(tr("Type an answer."));
    try {
      const added = actions.suggestPollOption(p.id, label, voter, time);
      const after = getState().polls.find((x) => x.id === p.id) ?? before;
      momentFeel("poll");
      const dismiss = toast({
        body: withMark("poll", added ? tr("Added “{option}” with your vote.", { option: label.trim() }) : tr("“{option}” was already there. Your vote is on it.", { option: label.trim() })),
        uniqueID: "undo",
        endContent: <Button label={tr("Undo")} variant="ghost" size="md" onClick={() => { actions.putPollBack(before, after); dismiss(); }} />,
      });
      close();
    } catch (x) {
      setErr(x instanceof ActionError ? x.message : tr("Couldn’t add that."));
    }
  };
  if (!open) {
    return (
      <span className="poll-suggest">
        <Button variant="ghost" label={len ? tr("Suggest another time") : tr("Suggest another answer")} icon={<Icon icon={glyph("plus")} />} onClick={() => { haptic("tap"); setOpen(true); }} />
      </span>
    );
  }
  return (
    <form className="poll-suggest-form" noValidate onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <VStack gap={2}>
        {len ? (
          <VStack gap={2}>
            <DateInput label={tr("Day")} value={asDate(day)} onChange={(v) => { if (v) { setDay(v); setErr(""); } }} format="date_weekday" weekStartsOn={weekStartDay()} width="100%" />
            <TimeInput label={tr("Starts")} value={asTime(from)} onChange={(v) => { if (v) { setFrom(v); setErr(""); } }} width="100%" hourFormat={clockFormat()} />
          </VStack>
        ) : (
          <TextInput label={tr("Your answer")} placeholder={tr("Something else")} value={text} onChange={(v) => { setText(v); setErr(""); }} onEnter={submit} enterKeyHint="done" hasAutoFocus autoComplete="off" width="100%" status={err ? { type: "error", message: err } : undefined} />
        )}
        {len && err ? <Text type="supporting" role="alert">{err}</Text> : null}
        {/* Under 360 px the two buttons stack full width so neither label is cut (cs/pl/uk/bg, QA gate). */}
        <div className="poll-suggest-actions">
          <Button variant="ghost" label={tr("Cancel")} onClick={close} />
          <Button variant="primary" type="submit" label={tr("Add")} />
        </div>
      </VStack>
    </form>
  );
}

/** A poll's stamp: the day voting closes, or the day it was sent. */
function pollStamp(p: Poll) {
  const ms = p.deadline ? atLocal(p.deadline, "12:00") : p.createdAt;
  const d = stampParts(ms);
  return { top: p.deadline ? tr("Closes") : tr("Sent"), big: d.day, bottom: d.month };
}

/** How many costs the list shows before "See all": the settle-up part stays within reach. */
const COSTS_SHOWN = 8;

/** Brings the payments that would even things out into view, and lights them for a moment. */
function showSettling(c: Currency) {
  const el = document.getElementById(`settle-${c}`);
  if (!el) return;
  el.scrollIntoView({ block: "center", behavior: prefersReducedMotion() ? "auto" : "smooth" });
  el.setAttribute("data-found", "");
  window.setTimeout(() => el.removeAttribute("data-found"), 1600);
}

function Money({ s, sp }: { s: State; sp: Space }) {
  const { onlyHere } = useSyncStatus();
  const add = useAdd();
  const undo = useUndoToast();
  const expenses = newestFirst(s.expenses.filter((e) => e.spaceId === sp.id));
  const settlements = s.settlements.filter((e) => e.spaceId === sp.id);
  const alone = sp.members.length < 2;
  const [all, setAll] = useState(false);
  const shown = all || expenses.length <= COSTS_SHOWN + 2 ? expenses : expenses.slice(0, COSTS_SHOWN);
  // Free sees the list, the total and the balance first; the budget (Pro) leads only where one is set up and open.
  const pro = useSpacePro(sp.id);
  const budgetFirst = pro && s.budgets.some((b) => b.spaceId === sp.id && b.monthlyMinor > 0);
  const currencies = [...new Set([...expenses.map((e) => e.currency), ...settlements.map((x) => x.currency)])] as Currency[];
  const loc = formatLocale();
  const fmt = (n: number, c: Currency) => formatMoney({ amountMinor: n, currency: c }, loc);
  const [paying, setPaying] = useState<SettlementRecord | null>(null);
  const glide = useGlide();
  const toast = useToast();
  // A nudge through their own chat (WCW-077). Never a payment: WeCanWhen doesn't move money.
  const remind = async (x: { from: string; currency: Currency; amountMinor: number }) => {
    const lastCost = expenses.find((e) => e.paidBy === ME && e.currency === x.currency && e.shares.some((sh) => sh.memberId === x.from));
    const text = payBackText({ space: sp.name, amount: fmt(x.amountMinor, x.currency), latest: lastCost?.title });
    haptic("tap");
    if (navigator.share) {
      try { await navigator.share({ text }); return; } catch (e) { if ((e as DOMException)?.name === "AbortError") return; }
    }
    try { await navigator.clipboard.writeText(text); toast({ body: tr("Reminder for {name} copied. Paste it into your chat.", { name: nameOf(s, x.from) }) }); }
    catch { toast({ body: tr("Couldn’t open sharing on this device.") }); }
  };
  const payLabel = (x: { from: string; to: string; currency: Currency; amountMinor: number }) =>
    x.from === ME ? tr("You paid {to} {amount}", { to: nameOf(s, x.to), amount: fmt(x.amountMinor, x.currency) })
    : x.to === ME ? tr("{from} paid you {amount}", { from: nameOf(s, x.from), amount: fmt(x.amountMinor, x.currency) })
    : tr("{from} paid {to} {amount}", { from: nameOf(s, x.from), to: nameOf(s, x.to), amount: fmt(x.amountMinor, x.currency) });
  const thanksText = (e: Expense) => (COSTS_TOGETHER && e.thanks?.length ? ` · ${tr("Thanks from {names}", { names: nameList(e.thanks.map((id) => nameOf(s, id))) })}` : "");
  const about = (e: Expense) => metaLine(COSTS_TOGETHER && e.treat ? `${e.paidBy === ME ? tr("Your treat") : tr("{name}’s treat", { name: nameOf(s, e.paidBy) })} · ${fmtDayShort(atLocal(e.date, "12:00"))}${thanksText(e)}` : `${e.paidBy === ME ? tr("You paid") : tr("{name} paid", { name: nameOf(s, e.paidBy) })} · ${alone || e.shares.length === sp.members.length ? "" : `${splitWays(e.shares.length)} · `}${fmtDayShort(atLocal(e.date, "12:00"))}${thanksText(e)}`);
  // One set of verbs per cost or payment: the hold menu, the three-dot button and the swipe (WCW-093, WCW-101).
  const dropExpense = (id: string) => { const e = getState().expenses.find((x) => x.id === id); if (!e) return; actions.deleteExpense(e.id); undo(tr("Deleted “{title}”", { title: e.title }), () => actions.restore("expenses", e)); };
  const dropPayment = (id: string) => { const x = getState().settlements.find((y) => y.id === id); if (!x) return; actions.deleteSettlement(x.id); undo(tr("Payment deleted"), () => actions.restore("settlements", x)); };
  const thankable = (e: Expense | undefined) => COSTS_TOGETHER && !!e && e.paidBy !== ME && sp.members.some((m) => m.id === e.paidBy);
  const hasReceipt = (e: Expense | undefined) => !!e && !!billOf(e);
  const expenseActions = (id: string): ItemAction[] => [
    ...(thankable(expenses.find((e) => e.id === id)) ? [thankAction(id)] : []),
    { id: "edit", label: tr("Edit"), icon: "pencil", onSelect: () => add("expense", { expenseId: id }) },
    ...(hasReceipt(expenses.find((e) => e.id === id)) ? [{ id: "receipt", label: tr("Share as a receipt"), short: tr("Share"), icon: "share" as const, onSelect: () => openReceipt({ costId: id }) }] : []),
    { id: "delete", label: tr("Delete cost"), short: tr("Delete"), icon: "trash", isDestructive: true, onSelect: () => dropExpense(id) },
  ];
  const thankAction = (id: string): ItemAction => {
    const on = !!expenses.find((e) => e.id === id)?.thanks?.includes(ME);
    return { id: "thanks", label: on ? tr("Take thanks back") : tr("Say thanks"), icon: "heart", onSelect: () => { haptic("success"); actions.thankFor(id, !on); } };
  };
  const paymentActions = (id: string): ItemAction[] => [{ id: "delete", label: tr("Delete payment"), short: tr("Delete"), icon: "trash", isDestructive: true, onSelect: () => dropPayment(id) }];
  const payButtons = (x: SettlementRecord) => (
    <>
      {x.to === ME && !COSTS_TOGETHER && <Button variant="ghost" size="md" label={tr("Remind")} onClick={() => void remind(x)} />}
      <Button variant="secondary" size="md" label={tr("Mark paid")} onClick={() => setPaying(x)} />
    </>
  );
  // What evens the whole space out, as one receipt for their chat (WCW-228).
  const shareAll = (c: Currency) => <IconButton variant="ghost" size="md" label={tr("Share as a receipt")} icon={<Icon icon={glyph("share")} />} onClick={() => { haptic("tap"); openReceipt({ spaceId: sp.id, currency: c }); }} />;
  // Between two people there is one payment, and it stands with the balance on top (WCW-226): the same
  // amount used to come four times. A bigger group has its own part under the list, and so do two
  // people when someone who left is still in a cost.
  const two = sp.members.length === 2;
  const onTop = (c: Currency) => {
    const now = two && expenses.some((e) => e.currency === c) ? standing(c, expenses, settlements, ME) : null;
    return !!now && (now.settled || !!now.only);
  };
  return (
    <>
      {expenses.length > 0 && <CostsSummary expenses={expenses} settlements={settlements} alone={alone} pay={two ? (x) => <>{payButtons(x)}{shareAll(x.currency)}</> : undefined} onSettle={showSettling} />}
      <VStack gap={2}>
        <Button variant="primary" size="lg" width="100%" label={tr("Add a cost")} icon={<Icon icon={glyph("plus")} />} onClick={() => add("expense", { spaceId: sp.id, inSpace: true })} />
        <SplitBillButton sp={sp} />
      </VStack>
      {COSTS_TOGETHER && <PlanCostCard s={s} sp={sp} />}
      {budgetFirst && <BudgetGlance s={s} sp={sp} place="space" />}
      {expenses.length === 0 && (
        <Card variant="muted"><EmptyState isCompact title={tr("No costs yet")} description={alone ? tr("Add what you spend: the list and the total build up here.") : tr("Add what you pay for: everyone here sees the list, the total and where each of you stands. WeCanWhen never moves money.")} /></Card>
      )}
      {expenses.length > 0 && (
        <VStack gap={3}>
          <SectionHeader title={tr("All costs")} />
          <Card padding={0}>
            <HoldMenu actionsFor={expenseActions} label={(id) => tr("Actions for {title}", { title: expenses.find((e) => e.id === id)?.title ?? "" })}>
            <List hasDividers aria-label={tr("All costs")}>
              {shown.map((e) => (
                <ListItem
                  key={e.id}
                  itemKey={e.id}
                  {...holdKey(e.id)}
                  swipe={swipeFor(e.id, expenseActions(e.id))}
                  onClick={() => add("expense", { expenseId: e.id })}
                  label={<Text weight="semibold">{e.title}</Text>}
                  description={onlyHere.includes(e.id) ? <OnlyHere>{about(e)}</OnlyHere> : about(e)}
                  endContent={
                    <HStack gap={1} vAlign="center">
                      {/* A treat from someone else keeps its price to itself; it is in the cost if you open it. */}
                      {COSTS_TOGETHER && e.treat && e.paidBy !== ME ? <Icon icon={glyph("heart")} color="secondary" /> : <Text weight="semibold" hasTabularNumbers>{fmt(e.totalMinor, e.currency)}</Text>}
                      <MoreButton label={tr("More for {title}", { title: e.title })} actions={expenseActions(e.id)} />
                    </HStack>
                  }
                />
              ))}
            </List>
            </HoldMenu>
          </Card>
          {shown.length < expenses.length && <HStack className="edge-start"><Button variant="ghost" label={trn(expenses.length, "See all {n} cost", "See all {n} costs")} onClick={() => { haptic("tap"); setAll(true); }} /></HStack>}
        </VStack>
      )}
      {COSTS_TOGETHER && <HoursCard s={s} sp={sp} />}
      {(!alone || settlements.length > 0) && currencies.filter((c) => !onTop(c)).map((c) => {
        const now = standing(c, expenses, settlements, ME);
        if (!now || now.settled) return null;
        const title = COSTS_TOGETHER ? tr("Even out now, if you like") : tr("To settle up");
        return (
          <VStack key={c} gap={3}>
            <VStack gap={1}>
              <SectionHeader title={currencies.length > 1 ? `${title} · ${c}` : title} action={shareAll(c)} />
              <Text type="supporting" color="secondary" className="balance-scope">{tr(BALANCE_SCOPE)}</Text>
            </VStack>
            <GlideCard padding={0} id={`settle-${c}`}>
              <List hasDividers>
                {now.payments.map((x) => (
                  <ListItem
                    key={`${x.from}-${x.to}`}
                    // One line where the words fit; longer ones ("Позначити сплаченим") go under the names by themselves.
                    label={
                      <HStack gap={2} vAlign="center" justify="between" wrap="wrap" width="100%">
                        <VStack gap={0}>
                          <HStack gap={1} vAlign="center"><Text weight="semibold">{nameOf(s, x.from)}</Text><Icon icon={glyph("arrowRight")} size="sm" color="secondary" /><Text weight="semibold">{nameOf(s, x.to)}</Text></HStack>
                          <Text type="supporting" color="secondary" hasTabularNumbers>{fmt(x.amountMinor, c)}</Text>
                        </VStack>
                        <HStack gap={1} vAlign="center">{payButtons(x)}</HStack>
                      </HStack>
                    }
                  />
                ))}
              </List>
              <VStack paddingInline={2} className="fold-row">
                <Collapsible animatedLayout={glide} defaultIsOpen={false} trigger={<Text weight="semibold">{tr("Balances")}</Text>}>
                  <VStack gap={2} paddingBlock={2} role="list">
                    {now.people.map(([id, v]) => (
                      <HStack key={id} gap={2} vAlign="center" role="listitem">
                        <Face s={s} id={id} size="sm" tooltip={false} />
                        <Text className="grow">{nameOf(s, id)}</Text>
                        <Text weight="semibold" hasTabularNumbers className={COSTS_TOGETHER ? undefined : v > 0 ? "money-pos" : "money-neg"}>{COSTS_TOGETHER ? (v > 0 ? tr("{amount} ahead", { amount: fmt(v, c) }) : tr("{amount} to even out", { amount: fmt(-v, c) })) : v > 0 ? (id === ME ? tr("get back {amount}", { amount: fmt(v, c) }) : tr("gets back {amount}", { amount: fmt(v, c) })) : id === ME ? tr("owe {amount}", { amount: fmt(-v, c) }) : tr("owes {amount}", { amount: fmt(-v, c) })}</Text>
                      </HStack>
                    ))}
                  </VStack>
                </Collapsible>
              </VStack>
            </GlideCard>
          </VStack>
        );
      })}
      {settlements.length > 0 && (
        <VStack gap={3}>
          <SectionHeader title={tr("Payments recorded")} />
          <Card padding={0}>
            <HoldMenu actionsFor={paymentActions} label={() => tr("Actions for this payment")}>
            <List hasDividers>
              {settlements.map((x) => (
                <ListItem
                  key={x.id}
                  itemKey={x.id}
                  {...holdKey(x.id)}
                  swipe={swipeFor(x.id, paymentActions(x.id))}
                  label={<Text weight="semibold">{payLabel(x)}</Text>}
                  description={fmtDayShort(atLocal(x.date, "12:00"))}
                  endContent={<MoreButton label={tr("More for payment: {payment}", { payment: payLabel(x) })} actions={paymentActions(x.id)} />}
                />
              ))}
            </List>
            </HoldMenu>
          </Card>
        </VStack>
      )}
      {!budgetFirst && !(alone && sp.kind === "personal") && <BudgetGlance s={s} sp={sp} place="space" />}
      <AlertDialog
        isOpen={!!paying}
        onOpenChange={(o) => !o && setPaying(null)}
        title={paying ? tr("Record this payment: {payment}?", { payment: payLabel(paying) }) : ""}
        description={tr("WeCanWhen never moves money. This only records a payment made outside the app. You can delete it later.")}
        actionLabel={tr("Record payment")}
        onAction={() => { if (paying) { const id = actions.addSettlement({ ...paying, spaceId: sp.id, date: todayISO() }); undo(tr("Payment recorded"), () => actions.deleteSettlement(id)); } setPaying(null); }}
      />
    </>
  );
}

function Notes({ s, sp }: { s: State; sp: Space }) {
  const undo = useUndoToast();
  const add = useAdd();
  const notes = s.notes.filter((n) => n.spaceId === sp.id);
  const toast = useToast();
  const noteActions = (id: string): ItemAction[] => {
    const n = getState().notes.find((x) => x.id === id);
    if (!n) return [];
    return [
      { id: "edit", label: tr("Edit"), icon: "pencil", onSelect: () => add("note", { noteId: n.id, spaceId: n.spaceId, inSpace: true }) },
      { id: "copy", label: tr("Copy text"), short: tr("Copy"), icon: "note", onSelect: async () => {
        try { await navigator.clipboard.writeText(n.text); haptic("tap"); toast({ body: tr("Note copied") }); }
        catch { toast({ body: tr("Couldn’t copy on this device.") }); }
      } },
      { id: "delete", label: tr("Delete note"), short: tr("Delete"), icon: "trash", isDestructive: true, onSelect: () => { actions.deleteNote(n.id); undo(tr("Note deleted"), () => actions.restore("notes", n)); } },
    ];
  };
  return (
    <>
      <QuickAdd label={tr("Add note")} placeholder={tr("Write a note")} onAdd={(v) => actions.addNote(sp.id, v)} />
      {notes.length === 0 && <Card variant="muted"><EmptyState isCompact title={tr("No notes yet")} description={tr("Door codes, Wi-Fi, gift ideas: keep them here.")} actions={<Button variant="secondary" label={tr("Write the first note")} onClick={() => add("note", { spaceId: sp.id, inSpace: true })} />} /></Card>}
      {notes.length > 0 && <HoldMenu actionsFor={noteActions} label={() => tr("Actions for this note")}><VStack gap={4}>{notes.map((n) => (
        // A one-row list inside the note, so it swipes like every other row (WCW-101).
        <Card key={n.id} padding={0} variant="yellow">
          <List>
            <ListItem
              itemKey={n.id}
              {...holdKey(n.id)}
              swipe={swipeFor(n.id, noteActions(n.id))}
              onClick={() => add("note", { noteId: n.id, spaceId: n.spaceId, inSpace: true })}
              label={<Text textWrap="pretty" className="pre-wrap">{n.text}</Text>}
              description={`${fmtDayShort(n.createdAt)} · ${fmtTime(n.createdAt)}`}
              endContent={<MoreButton label={tr("More for this note")} actions={noteActions(n.id)} />}
            />
          </List>
        </Card>
      ))}</VStack></HoldMenu>}
    </>
  );
}

function People({ sp }: { sp: Space }) {
  const { onlyHere } = useSyncStatus();
  const glide = useGlide();
  const router = useRouter();
  const s = useAppState()!;
  const linked = !!s.cloud;
  const [err, setErr] = useState("");
  const [link, setLink] = useState("");
  const [name, setName] = useState(sp.name);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [removing, setRemoving] = useState<{ id: string; name: string } | null>(null);
  /** Somebody else runs this space: its name and who is in it are theirs to change (the database refuses anybody else), I can leave (WCW-238). */
  const leaving = linked && sp.owner !== ME;
  const toast = useToast();
  // The analytics question waits on this tab: it lay over the sign-in and the invite buttons (WCW-242).
  useEffect(() => holdConsent(), []);
  // The server refuses to delete a space with a live Pro subscription (billing
  // trigger), so say so here instead of letting the space vanish and come back (WCW-206).
  const proLine = useProLine(sp.id);
  const subBlocksDelete = linked && !leaving && proLine?.kind === "subscription";
  const lifetimeEnds = !leaving && proLine?.kind === "lifetime";
  const saveCopy = () => { if (downloadSpace(getState(), sp.id)) { haptic("success"); toast({ body: tr("Space downloaded") }); } };
  const pro = useHasPro(sp.id); // paid or free trial: matches the cap above (spaceMemberCap)
  const cap = spaceMemberCap(s, sp.id);
  // Offer Pro to the owner once the Free limit is reached (only when Pro is on sale).
  const showUpgrade = billingEnv().enabled && !pro && sp.kind !== "personal" && sp.owner === ME && sp.members.length >= cap;
  // Spaces made before the smaller limits (WCW-D71) keep everyone; nobody new can be added.
  const peopleLine = sp.members.length > cap
    ? (pro ? tr("{people}. On Pro this space holds up to {cap}, so nobody new can be added.", { people: peopleCount(sp.members.length), cap }) : tr("{people}. On Free this space holds up to {cap}, so nobody new can be added.", { people: peopleCount(sp.members.length), cap }))
    : pro ? tr("{n} of {cap} people on Pro", { n: sp.members.length, cap }) : tr("{n} of {cap} people on Free", { n: sp.members.length, cap });
  const invite = async (memberId?: string, who?: string) => {
    setErr("");
    setLink("");
    try {
      // The link says which space and who invited (WCW-102), in the fragment only.
      const url = withInviteNames(await createInviteLink(sp.id, memberId), { space: sp.name, by: s.profile.name });
      setLink(url);
      await share(url, inviteMessage({ who, space: sp.name, by: s.profile.name }));
    } catch (x) {
      setErr(x instanceof InviteError ? x.message : tr("Couldn’t create an invite link. Check your connection."));
    }
  };
  const mayRemove = (id: string) => id !== ME && !leaving;
  // Same menu as every other row (WCW-069): no loose remove icon.
  const memberActions = (id: string): ItemAction[] => {
    const m = sp.members.find((x) => x.id === id);
    if (!m || !mayRemove(m.id)) return [];
    return [{ id: "remove", label: tr("Remove from space"), short: tr("Remove"), confirms: true, icon: "x", isDestructive: true, onSelect: () => { const why = memberRemovalBlock(s, sp.id, m.id); setErr(why ?? ""); if (!why) setRemoving({ id: m.id, name: m.name }); } }];
  };
  return (
    <>
      <Card padding={0}>
        <HoldMenu actionsFor={memberActions} label={(id) => tr("Actions for {title}", { title: sp.members.find((m) => m.id === id)?.name ?? "" })}>
        <List hasDividers>
          {sp.members.map((m) => (
            <ListItem
              key={m.id}
              itemKey={m.id}
              {...(mayRemove(m.id) ? holdKey(m.id) : {})}
              swipe={mayRemove(m.id) ? swipeFor(m.id, memberActions(m.id)) : undefined}
              startContent={<Face s={s} id={m.id} tooltip={false} />}
              label={<Text weight="semibold">{m.id === ME ? (s.profile.name.trim() ? tr("{name} (you)", { name: s.profile.name.trim() }) : trc("person", "You")) : m.name}</Text>}
              description={m.id === sp.owner ? tr("Owner") : onlyHere.includes(m.id) ? <OnlyHere /> : m.account || !cloudEnabled ? tr("Member") : tr("Not joined yet")}
              endContent={
                <HStack gap={1}>
                  {linked && m.id !== ME && !m.account && sp.owner === ME && <Button variant="secondary" label={tr("Invite")} onClick={() => invite(m.id, m.name)} />}
                  {mayRemove(m.id) && <MoreButton label={tr("More for {title}", { title: m.name })} actions={memberActions(m.id)} />}
                </HStack>
              }
            />
          ))}
        </List>
        </HoldMenu>
      </Card>
      {leaving ? <Text type="supporting" color="secondary">{peopleLine}</Text> : (
        <QuickAdd
          label={tr("Add a person")}
          placeholder={tr("Add a person by name")}
          description={peopleLine}
          onAdd={(v) => { try { actions.addMember(sp.id, v); setErr(""); } catch (x) { setErr(x instanceof ActionError ? x.message : tr("Couldn’t add.")); if (showUpgrade) offerPro("limit", sp.id, 300); } }}
        />
      )}
      <ProStatusLine spaceId={sp.id} />
      {err && <Banner status="error" title={err} />}
      {showUpgrade && (
        <Card padding={4}>
          <VStack gap={2}>
            <Text weight="semibold">{tr("This space is full on Free")}</Text>
            <Text type="supporting" color="secondary" textWrap="pretty">{tr("Pro makes room for up to {cap} people, for everyone in {space}, and it no longer counts toward your {spaces} free spaces. Cancel any time.", { cap: memberCap(true), spaces: OFFER.free.spaces, space: spaceLabel(sp) })}</Text>
            <HStack><Button variant="primary" size="md" label={tr("See Pro")} href={`/app/pro?space=${encodeURIComponent(sp.id)}`} /></HStack>
          </VStack>
        </Card>
      )}
      {linked ? (
        sp.owner === ME && <Button variant="secondary" label={tr("Invite someone new")} onClick={() => invite()} />
      ) : cloudEnabled ? <SignInToInvite /> : null}
      {link && (
        <Card variant="green" padding={4}>
          <VStack gap={2} role="status">
            <Text type="supporting">{tr("One-time link, valid for 7 days. Send it privately.")}</Text>
            <TextInput label={tr("Invite link")} isLabelHidden value={link} isReadOnly />
            <HStack><Button variant="primary" size="md" label={tr("Share link")} onClick={() => share(link, inviteMessage({ space: sp.name, by: s.profile.name }))} /></HStack>
          </VStack>
        </Card>
      )}

      {/* Rarely needed, so out of the way like More details on the forms (WCW-069). */}
      <GlideCard padding={4}>
        <Collapsible animatedLayout={glide} defaultIsOpen={false} trigger={<VStack gap={0.5}><Text weight="semibold">{tr("Space settings")}</Text><Text type="supporting" color="secondary">{leaving ? tr("Leave space") : tr("Name, delete space")}</Text></VStack>}>
          <VStack gap={4} paddingBlockStart={3}>
            {!leaving && (
              <TextInput label={tr("Space name")} value={name} onChange={setName} width="100%" onEnter={() => name.trim() && name.trim() !== sp.name && actions.renameSpace(sp.id, name.trim())} />
            )}
            {!leaving && name.trim() && name.trim() !== sp.name && (
              <span className="quick-chip"><Button variant="primary" label={tr("Save name")} width="100%" onClick={() => { haptic("success"); actions.renameSpace(sp.id, name.trim()); }} /></span>
            )}
            {/* Download this space (WCW-206): JSON of what this device holds for it, nothing uploaded */}
            <Button variant="secondary" label={tr("Download this space")} icon={<Icon icon={glyph("download")} />} onClick={saveCopy} />
            {subBlocksDelete && (
              <Banner
                status="warning"
                title={tr("Cancel Pro before deleting this space")}
                description={proLine?.you_pay
                  ? tr("Deleting a space doesn’t cancel its Pro. Cancel in Manage billing above; once Pro has ended, you can delete the space.")
                  : proLine?.payer
                    ? tr("{name} pays for Pro here. Pro has to end before the space can be deleted.", { name: proLine.payer })
                    : tr("Pro has to end before the space can be deleted.")}
              />
            )}
            <Button variant="ghost" label={leaving ? tr("Leave space") : tr("Delete space")} icon={<Icon icon={glyph(leaving ? "x" : "trash")} />} isDisabled={subBlocksDelete} onClick={() => setConfirmDelete(true)} />
          </VStack>
        </Collapsible>
      </GlideCard>

      <AlertDialog
        isOpen={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={leaving ? tr("Leave “{space}”?", { space: spaceLabel(sp) }) : tr("Delete “{space}”?", { space: spaceLabel(sp) })}
        description={leaving ? tr("You’ll need a new invite to come back.") : [
          linked ? tr("Everything in it is deleted for everyone in it. This can’t be undone.") : tr("Everything in it is deleted from this device. This can’t be undone."),
          lifetimeEnds ? tr("Its founding lifetime Pro ends for good: it can’t be moved to another space.") : "",
          tr("Download it first if you might want it."),
        ].filter(Boolean).join(" ")}
        actionLabel={leaving ? tr("Leave") : tr("Delete space")}
        onAction={() => { actions.deleteSpace(sp.id); router.push("/app/spaces"); }}
      />
      <AlertDialog
        isOpen={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={tr("Remove {name}?", { name: removing?.name ?? "" })}
        description={tr("Their free and busy times in this space are removed too.")}
        actionLabel={tr("Remove")}
        onAction={() => { if (removing) { try { actions.removeMember(sp.id, removing.id); } catch (x) { setErr(x instanceof ActionError ? x.message : tr("Couldn’t remove.")); } } setRemoving(null); }}
      />
    </>
  );
}

/**
 * Inviting needs an account, so the sign-in is right here (WCW-242): Today's invite card leads to this
 * tab, and a sentence that pointed to Settings was where people stopped. Once the account has the space,
 * the invite buttons take this place.
 */
function SignInToInvite() {
  const { ready, session } = useAccount();
  const [open, setOpen] = useState(wasSigningIn); // also after a reload while waiting for the code (WCW-252)
  const box = useRef<HTMLDivElement>(null);
  // The form opens low on a phone, half under the tab bar: bring it up, ready to type.
  useEffect(() => {
    if (!open) return;
    box.current?.scrollIntoView({ block: "center", behavior: prefersReducedMotion() ? "auto" : "smooth" });
    box.current?.querySelector<HTMLInputElement>('input[type="email"]')?.focus({ preventScroll: true });
  }, [open]);
  if (!ready) return null;
  return (
    <VStack gap={3} ref={box}>
      {!session && <Text type="supporting" color="secondary" textWrap="pretty">{tr("Sign in to send invite links, so people can join from their own phones.")}</Text>}
      {open || session ? <AccountSection embedded /> : <Button variant="primary" width="100%" label={tr("Sign in with email")} onClick={() => setOpen(true)} />}
    </VStack>
  );
}

async function share(url: string, text: string) {
  try {
    if (navigator.share) return await navigator.share({ title: tr("WeCanWhen invite"), text, url });
    await navigator.clipboard.writeText(`${text} ${url}`);
  } catch {
    /* cancelled or not allowed: the link stays visible to copy */
  }
}
