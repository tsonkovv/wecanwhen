"use client";
/**
 * Who's in (WCW-052): you answer a plan with going, maybe or can't, and a cost from it is split
 * between the people going, without typing the list again. Everybody answers for themselves on
 * their own phone, and here you see what they said (WCW-256). A name nobody has joined as yet
 * can't say anything, so it says that, with the way to invite them.
 */
import { useState } from "react";
import { notifyMoment } from "@/lib/push";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack } from "@astryxdesign/core/HStack";
import { StackItem } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { VStack } from "@astryxdesign/core/VStack";
import { Face } from "@/components/ui/Face";
import { glyph } from "@/components/ui/glyph";
import { RollingNumber } from "@/components/ui/RollingNumber";
import { celebrate } from "@/lib/celebrate";
import { cloudEnabled } from "@/lib/cloud/client";
import { SharePlanButton } from "./SharePlanButton";
import { canAnswer, FORMER_MEMBER, notJoined, othersWithAccount } from "@/lib/people";
import { haptic } from "@/lib/prefs";
import { fmtDateLong, isoFromMs, stampParts, fmtTimeRange } from "@/lib/dates";
import { hueFor } from "@/components/ui/spaceHue";
import { InviteButton } from "./InviteButton";
import { InviteCard } from "./InviteCard";
import { ANSWER_LABEL, ANSWERS, goingIds, tally, type Answer } from "@/lib/domain/whosIn";
import { COSTS_TOGETHER, wereThere } from "@/lib/domain/costsTogether";
import { tr, useI18n } from "@/lib/i18n";
import { useInvitesSent } from "@/lib/invitesSent";
import { countIfAsked } from "@/lib/askCount";
import { spaceLabel } from "@/lib/spaceName";
import { actions, ME, memberName, spaceById, type CalEvent, type State } from "@/lib/store";

export function WhosIn({ s, event, canSplit, onSplit }: { s: State; event: CalEvent; canSplit: boolean; onSplit: (among: string[]) => void }) {
  useI18n();
  const [now] = useState(() => Date.now());
  const sent = useInvitesSent();
  const sp = spaceById(s, event.spaceId);
  const ids = sp?.members.map((m) => m.id) ?? [];
  const said = (id: string) => event.rsvp?.[id];
  // Nobody waits for an answer from somebody who has deleted their account; the one they gave stays.
  const others = (sp?.members ?? []).filter((m) => m.id !== ME && (said(m.id) || m.name !== FORMER_MEMBER)).map((m) => m.id);
  // Somebody who can't answer yet isn't "not answered".
  const asked = ids.filter((id) => said(id) || canAnswer(sp, id, cloudEnabled));
  const names = sp ? notJoined(sp) : [], waiting = names.filter((m) => !asked.includes(m.id));
  const t = tally(event.rsvp, asked);
  const going = goingIds(event.rsvp, ids);
  const shares = going.length ? wereThere(event.rsvp, ids, names.map((m) => m.id)) : [];
  const time = event.allDay ? tr("All day") : fmtTimeRange(event.start, event.end);
  const stamp = stampParts(event.start);
  const name = memberName(s, ME);
  const answer = (a: Answer, on: boolean) => {
    // The moment everyone says yes is the peak: a small burst from the button just tapped.
    const allIn = on && a === "going" && asked.length > 1 && asked.every((id) => id === ME || said(id) === "going");
    if (on) countIfAsked("event", event.id);
    actions.answerEvent(event.id, on ? a : null);
    if (on) notifyMoment("answer");
    if (allIn) celebrate(document.activeElement);
    else if (on) haptic(a === "going" ? "success" : "tap");
  };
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
      <VStack gap={4}>
      <VStack gap={2} data-testid="my-answer">
        <Text weight="semibold">{event.end > now ? tr("Are you coming?") : name}</Text>
        <HStack gap={1} wrap="wrap" className="whosin-answers">
          {ANSWERS.map((a) => (
            <ToggleButton
              key={a}
              size="md"
              label={`${name}: ${tr(ANSWER_LABEL[a])}`}
              isPressed={said(ME) === a}
              pressedIcon={<Icon icon={glyph("check")} />}
              onPressedChange={(on) => answer(a, on)}
            >
              {tr(ANSWER_LABEL[a])}
            </ToggleButton>
          ))}
        </HStack>
      </VStack>
      {others.length > 0 && (
        <VStack gap={2}>
          {/* While only I can answer, my own button says it all. */}
          {asked.length > 1 && (
            <Text type="supporting" color="secondary" role="status">
              <RollingNumber value={`${tr("{going} going · {maybe} maybe · {no} can’t", { going: t.going, maybe: t.maybe, no: t.no })}${t.waiting ? ` · ${tr("{n} not answered", { n: t.waiting })}` : ""}`} />
            </Text>
          )}
          <VStack gap={2} role="list" aria-label={tr("Who’s in")}>
            {others.map((id) => {
              const a = said(id), isWaiting = waiting.some((m) => m.id === id);
              return (
                <HStack key={id} gap={3} vAlign="center" wrap="wrap" role="listitem" className="whosin-row">
                  <Face s={s} id={id} tooltip={false} />
                  <StackItem size="fill" className="whosin-who">
                    <VStack gap={0}>
                      <Text weight="semibold">{memberName(s, id)}</Text>
                      {!a && <Text type="supporting" color="secondary">{!isWaiting ? tr("No answer yet") : sp?.owner === ME && sent[id] ? tr("Invite sent") : tr("Not joined yet")}</Text>}
                    </VStack>
                  </StackItem>
                  {a ? <Badge variant={a === "going" ? "success" : "neutral"} label={tr(ANSWER_LABEL[a])} />
                    // Only who runs the space can invite. Signed out, the space's people are where the sign-in for it is.
                    : isWaiting && sp?.owner === ME && <InviteButton spaceId={sp.id} person={{ id, name: memberName(s, id) }} href={s.cloud ? undefined : `/app/space?id=${encodeURIComponent(sp.id)}&tab=people`} />}
                </HStack>
              );
            })}
          </VStack>
          {waiting.length > 0 && !othersWithAccount(sp).size && (
            <Text type="supporting" color="secondary" textWrap="pretty">
              {waiting.length === 1 ? tr("Only you see this so far. {name} can answer once they join.", { name: waiting[0].name }) : tr("Only you see this so far. The others can answer once they join.")}
            </Text>
          )}
        </VStack>
      )}
      </VStack>
      </InviteCard>
      <SharePlanButton event={event} width="100%" />
      {canSplit && (
        <Button
          variant={going.length ? "primary" : "secondary"}
          size="lg"
          width="100%"
          label={COSTS_TOGETHER ? tr("Add what it cost") : going.length && shares.length === going.length ? tr("Split a cost between the {n} going", { n: going.length }) : tr("Split a cost")}
          onClick={() => onSplit(shares)}
        />
      )}
    </VStack>
  );
}
