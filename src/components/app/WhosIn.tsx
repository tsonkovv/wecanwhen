"use client";
/**
 * Who's in (WCW-052): everyone in the space answers a plan with going, maybe or can't,
 * and a cost from the plan is split between the people going, without typing the list again.
 * Somebody who has joined answers on their own phone: here you see what they said (WCW-252).
 */
import { notifyMoment } from "@/lib/push";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack } from "@astryxdesign/core/HStack";
import { Text } from "@astryxdesign/core/Text";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { RollingNumber } from "@/components/ui/RollingNumber";
import { celebrate } from "@/lib/celebrate";
import { SharePlanButton } from "./SharePlanButton";
import { mayActFor } from "@/lib/people";
import { haptic } from "@/lib/prefs";
import { fmtDateLong, isoFromMs, stampParts, fmtTimeRange } from "@/lib/dates";
import { hueFor } from "@/components/ui/spaceHue";
import { InviteCard } from "./InviteCard";
import { ANSWER_LABEL, ANSWERS, goingIds, tally } from "@/lib/domain/whosIn";
import { COSTS_TOGETHER } from "@/lib/domain/costsTogether";
import { tr, useI18n } from "@/lib/i18n";
import { spaceLabel } from "@/lib/spaceName";
import { actions, memberName, spaceById, type CalEvent, type State } from "@/lib/store";

export function WhosIn({ s, event, canSplit, onSplit }: { s: State; event: CalEvent; canSplit: boolean; onSplit: (among: string[]) => void }) {
  useI18n();
  const sp = spaceById(s, event.spaceId);
  const ids = sp?.members.map((m) => m.id) ?? [];
  const t = tally(event.rsvp, ids);
  const going = goingIds(event.rsvp, ids);
  const time = event.allDay ? tr("All day") : fmtTimeRange(event.start, event.end);
  const stamp = stampParts(event.start);
  return (
    <VStack gap={4}>
      <InviteCard
        seed={event.id}
        from={sp ? spaceLabel(sp) : ""}
        hue={hueFor(sp?.kind)}
        stamp={{ top: stamp.weekday, big: stamp.day, bottom: stamp.month }}
        title={event.title}
        when={time}
        note={fmtDateLong(isoFromMs(event.start))}
        place="sheet"
      >
      <VStack gap={3}>
      <Text weight="semibold" role="status" className="whosin-tally">
        <RollingNumber value={`${tr("{going} going · {maybe} maybe · {no} can’t", { going: t.going, maybe: t.maybe, no: t.no })}${t.waiting ? ` · ${tr("{n} not answered", { n: t.waiting })}` : ""}`} />
      </Text>
      <VStack gap={3} role="list" aria-label={tr("Who’s in")}>
        {ids.map((id) => {
          const name = memberName(s, id);
          const said = event.rsvp?.[id];
          if (!mayActFor(sp, id)) return (
            <HStack key={id} gap={2} vAlign="center" wrap="wrap" role="listitem" className="whosin-row" data-theirs>
              <Text weight="semibold" className="whosin-name">{name}</Text>
              {said ? <Badge variant={said === "going" ? "success" : "neutral"} label={tr(ANSWER_LABEL[said])} /> : <Text color="secondary">{tr("No answer yet")}</Text>}
            </HStack>
          );
          return (
            <HStack key={id} gap={2} vAlign="center" wrap="wrap" role="listitem" className="whosin-row">
              <Text weight="semibold" className="whosin-name">{name}</Text>
              <HStack gap={1} wrap="wrap" className="whosin-answers">
                {ANSWERS.map((a) => (
                  <ToggleButton
                    key={a}
                    size="md"
                    label={`${name}: ${tr(ANSWER_LABEL[a])}`}
                    isPressed={said === a}
                    pressedIcon={<Icon icon={glyph("check")} />}
                    onPressedChange={(on) => {
                      // The moment everyone says yes is the peak: a small burst from the button just tapped.
                      const allIn = on && a === "going" && ids.length > 1 && ids.every((m) => m === id || event.rsvp?.[m] === "going");
                      actions.answerEvent(event.id, id, on ? a : null);
                      if (on) notifyMoment("answer");
                      if (allIn) celebrate(document.activeElement);
                      else if (on) haptic(a === "going" ? "success" : "tap");
                    }}
                  >
                    {tr(ANSWER_LABEL[a])}
                  </ToggleButton>
                ))}
              </HStack>
            </HStack>
          );
        })}
      </VStack>
      </VStack>
      </InviteCard>
      <SharePlanButton event={event} width="100%" />
      {canSplit && (
        <Button
          variant={going.length ? "primary" : "secondary"}
          size="lg"
          width="100%"
          label={COSTS_TOGETHER ? tr("Add what it cost") : going.length ? tr("Split a cost between the {n} going", { n: going.length }) : tr("Split a cost")}
          onClick={() => onSplit(going)}
        />
      )}
    </VStack>
  );
}
