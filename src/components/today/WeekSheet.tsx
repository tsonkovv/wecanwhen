"use client";
/**
 * "Your week together" (WCW-261): what the number on Today is made of, what was said about the plans and how to change it, the
 * weeks in a row, and a pause for a week that isn't one. Opened from the strip in "Today together".
 */
import { Button } from "@astryxdesign/core/Button";
import { DropdownMenu } from "@astryxdesign/core/DropdownMenu";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { List, ListItem } from "@astryxdesign/core/List";
import { Switch } from "@astryxdesign/core/Switch";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { metaLine } from "@/components/ui/MetaLine";
import { RollingNumber } from "@/components/ui/RollingNumber";
import { BottomSheet, LEAVING_MS } from "@/components/ui/Sheet";
import { fmtDayShort, parseISODate, startOfWeek } from "@/lib/dates";
import type { KeptAnswer } from "@/lib/domain/kept";
import { answerLine } from "@/lib/domain/planAnswers";
import { PLAN_POINTS, SHOP_CAP, TICK_POINTS } from "@/lib/domain/score";
import { msg, tr, trc, trn } from "@/lib/i18n";
import { pauseWeek, resumeWeek } from "@/lib/kept";
import { answerPlan, takeBackPlan } from "@/lib/planAnswer";
import { haptic, setPrefs, showsScore, usePrefs } from "@/lib/prefs";
import { ME, memberName, type CalEvent, type State } from "@/lib/store";
import { WEEK_PICTURE } from "@/lib/domain/weekPictureFlag";
import { openWeekPicture } from "@/lib/shareCards";
import { countStep } from "@/lib/togetherCount";
import { pictureSpaces } from "@/lib/weekPicture";
import { weekPlans, type Week } from "@/lib/weekTogether";
import { emptyWeek, pausedWords, pointWords, runWords, ScoreDays } from "./ScoreStrip";
import { EightWeeks, runLine } from "./Streak";

export const ANSWER: Record<KeptAnswer, string> = { kept: msg("It happened"), moved: msg("We moved it"), missed: msg("It didn’t") };

/** Each kind of point, in one short line. */
const COUNTS: { n: number; text: string }[] = [
  { n: PLAN_POINTS, text: msg("A plan that happened") },
  { n: TICK_POINTS, text: msg("A task or a chore ticked off") },
];

function Plan({ s, plan, onSaid }: { s: State; plan: CalEvent; onSaid: (id: string, isAnswered: boolean) => void }) {
  const said = answerLine(s.activity, plan);
  const say = (a: KeptAnswer) => {
    haptic(a === "kept" ? "success" : "soft");
    if (a === "kept" && said?.action !== "kept") countStep("plan_kept");
    answerPlan(plan, a);
    onSaid(plan.id, true);
  };
  const label = said ? trc("answer", "Change") : tr("Answer");
  const who = said && (said.by === ME ? trc("person", "You") : memberName(s, said.by));
  return (
    <ListItem
      label={<Text weight="medium">{plan.title}</Text>}
      description={metaLine([fmtDayShort(plan.start), said ? tr(ANSWER[said.action]) : tr("No answer yet"), who].filter(Boolean).join(" · "))}
      endContent={
        <DropdownMenu
          button={{ label, "aria-label": `${label}: ${plan.title}`, variant: "secondary", size: "md" }}
          hasChevron={false}
          alignment="end"
          items={[
            ...(["kept", "moved", "missed"] as const).map((a) => ({ id: a, label: tr(ANSWER[a]), icon: said?.action === a ? <Icon icon={glyph("check")} /> : undefined, onClick: () => say(a) })),
            ...(said ? [{ type: "divider" as const }, { id: "back", label: tr("Take the answer back"), icon: <Icon icon={glyph("undo")} />, onClick: () => { haptic("soft"); takeBackPlan(plan); onSaid(plan.id, false); } }] : []),
          ]}
        />
      }
    />
  );
}

export function WeekSheet({ s, week, joined, now, today, isOpen, onOpenChange, onSaid }: { s: State; week: Week; joined: ReadonlySet<string>; now: number; today: string; isOpen: boolean; onOpenChange: (open: boolean) => void; onSaid: (id: string, isAnswered: boolean) => void }) {
  const prefs = usePrefs();
  const { score, last, run, isPaused, isLastOpen } = week;
  const plans = weekPlans(s, joined, now);
  // This page is gone once the picture's sheet closes, and its button with it: the keyboard carries on at the row that opened it.
  const onBack = () => { setTimeout(() => { if (document.activeElement === document.body) document.querySelector<HTMLElement>(".score")?.focus({ preventScroll: true }); }, LEAVING_MS); };
  const marks = score.days.filter((d) => d.points > 0).map((d) => `${fmtDayShort(parseISODate(d.day).getTime())}: ${trn(d.points, "{n} point", "{n} points")}`);
  return (
    <BottomSheet isOpen={isOpen} onOpenChange={onOpenChange} label={tr("Your week together")} padding={4}>
      <VStack gap={5} data-testid="week-sheet">
        <HStack gap={2} vAlign="center" hAlign="between">
          <Heading level={2}>{tr("Your week together")}</Heading>
          <IconButton size="lg" label={tr("Close")} variant="ghost" icon={<Icon icon={glyph("x")} />} onClick={() => { haptic("soft"); onOpenChange(false); }} />
        </HStack>
        <VStack gap={2}>
          {isPaused ? <span className="score-head">{tr("This week is paused")}</span> : (
            <>
              <span className="score-top">
                {score.total ? <span className="score-n"><RollingNumber value={String(score.total)} /></span> : <span className="score-head">{emptyWeek(score.days, today)}</span>}
                <ScoreDays days={score.days} today={today} />
              </span>
              <span className="sr-only">{marks.join(", ")}</span>
              {score.total > 0 && <Text color="secondary">{pointWords(score.total, joined.size)}</Text>}
            </>
          )}
          <Text type="supporting" color="secondary" textWrap="pretty">
            {isPaused ? tr("Only for you: what you all tick off still counts for the others.") : last > 0 ? trn(last, "Last week: {n} point", "Last week: {n} points") : tr("Every Monday starts a new week.")}
          </Text>
          {WEEK_PICTURE && pictureSpaces(s).length > 0 && <HStack><Button variant="secondary" className="wrap-label" label={tr("Share your week")} icon={<Icon icon={glyph("share")} />} onClick={() => { haptic("tap"); onOpenChange(false); openWeekPicture({ week: startOfWeek(today) }, onBack); }} /></HStack>}
        </VStack>
        <VStack gap={2}>
          <Heading level={3}>{tr("How it counts")}</Heading>
          <ul className="score-how">
            {COUNTS.map(({ n, text }) => <li key={text}><strong>{n}</strong><Text>{tr(text)}</Text></li>)}
            <li><strong>{TICK_POINTS}</strong><Text>{joined.size > 1 ? tr("Something bought, up to {n} a day in each space", { n: SHOP_CAP }) : tr("Something bought, up to {n} a day", { n: SHOP_CAP })}</Text></li>
          </ul>
          <Text type="supporting" color="secondary" textWrap="pretty">{tr("Nothing is ever taken away. A plan that moved counts once it happens.")}</Text>
        </VStack>
        {plans.length > 0 && (
          <VStack gap={1}>
            <Heading level={3}>{tr("Did it happen?")}</Heading>
            <List hasDividers className="week-plans">{plans.map((p) => <Plan key={p.id} s={s} plan={p} onSaid={onSaid} />)}</List>
          </VStack>
        )}
        <VStack gap={3} className="week-run">
          <VStack gap={1}>
            <Heading level={3}>{runWords(run) || tr("Weeks in a row")}</Heading>
            <Text type="supporting" color="secondary" textWrap="pretty">{isPaused ? pausedWords(run) : run.weeks >= 2 || run.frozen ? runLine(run, isLastOpen) : tr("A week counts when one plan together happened. A quiet week is covered once.")}</Text>
          </VStack>
          <EightWeeks st={run} />
          <HStack>
            {isPaused
              ? <Button variant="secondary" className="wrap-label" label={tr("Carry on this week")} icon={<Icon icon={glyph("repeat")} />} onClick={() => { haptic("tap"); resumeWeek(today); }} />
              : <Button variant="secondary" className="wrap-label" label={tr("Pause this week")} icon={<Icon icon={glyph("clock")} />} onClick={() => { haptic("soft"); pauseWeek(today); }} />}
          </HStack>
        </VStack>
        <Switch label={tr("Show the score on Today")} description={tr("Off hides the number and the days. What to tick off stays.")} labelPosition="start" labelSpacing="spread" value={showsScore(prefs)} onChange={(v) => { haptic("tap"); setPrefs({ score: v }); }} />
      </VStack>
    </BottomSheet>
  );
}
