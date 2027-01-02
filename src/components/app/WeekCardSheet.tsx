"use client";
/**
 * A week of ours as a picture to share (WCW-262). It says when we are all free, what lies between, and nothing that is one
 * person's (what is on it is worked out in lib/weekPicture.ts). Here you pick whose week, which one, and the plans whose names
 * may be read on it: none until you tap one. Free for everybody, drawn on this phone.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { List, ListItem } from "@astryxdesign/core/List";
import { Text } from "@astryxdesign/core/Text";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { VStack } from "@astryxdesign/core/VStack";
import { useAdd } from "@/components/app/add/AddSheet";
import { ShareCardSheet, type CardLook } from "@/components/app/ShareCardSheet";
import type { CardSheetProps } from "@/components/app/ShareCards";
import { accentFor } from "@/components/app/SpaceSwitcher";
import { FitSegmented } from "@/components/ui/FitSegmented";
import { glyph } from "@/components/ui/glyph";
import { BottomSheet } from "@/components/ui/Sheet";
import { SheetHead } from "@/components/ui/SheetHead";
import { addDays, fmtWeekdayShort, isoFromMs, startOfWeek } from "@/lib/dates";
import { useI18n } from "@/lib/i18n";
import { keptLog } from "@/lib/planAnswer";
import { haptic, usePrefs, weekStartDay } from "@/lib/prefs";
import type { WeekOf } from "@/lib/shareCards";
import { spaceLabel } from "@/lib/spaceName";
import { ME, memberName, useAppState, type Space, type State } from "@/lib/store";
import { countWave1 } from "@/lib/togetherCount";
import { useNow } from "@/lib/useNow";
import { WEEK_LINK, weekAlt, weekRange, weekShareText } from "@/lib/weekCardText";
import { isAhead, pictureSpaces, weekPictureOf } from "@/lib/weekPicture";

export function WeekCardSheet({ of: { week, spaceId }, isOpen, onClose }: CardSheetProps<WeekOf>) {
  const s = useAppState();
  const { tr } = useI18n();
  // Whose it is stays what it was at the start, or what was tapped: never another space because the first one went meanwhile.
  const [picked, setPicked] = useState(() => { const all = s ? pictureSpaces(spaceId ? { ...s, activeSpaceId: spaceId } : s) : []; return all.length === 1 ? all[0].id : undefined; });
  const spaces = s ? pictureSpaces(picked ? { ...s, activeSpaceId: picked } : s) : [];
  const space = picked ? spaces.find((sp) => sp.id === picked) : undefined;
  const isGone = picked ? !space : spaces.length === 0;
  useEffect(() => { if (isOpen && isGone) onClose(); }, [isOpen, isGone, onClose]);
  if (!s || (picked && !space)) return null;
  if (space) return <OneWeek key={space.id} s={s} space={space} week={week} isOpen={isOpen} onClose={onClose} />;
  return (
    <BottomSheet isOpen={isOpen && spaces.length > 0} onOpenChange={(open) => { if (!open) onClose(); }} label={tr("Whose week?")} height="hug" padding={4}>
      <VStack gap={3}>
        <SheetHead title={tr("Whose week?")} onClose={onClose} />
        <List hasDividers>
          {spaces.map((sp) => (
            <ListItem key={sp.id} label={spaceLabel(sp)} startContent={<span className={`swatch ${accentFor(sp.kind)}`} aria-hidden />} onClick={() => { haptic("select"); setPicked(sp.id); }} />
          ))}
        </List>
      </VStack>
    </BottomSheet>
  );
}

function OneWeek({ s, space, week, isOpen, onClose }: { s: State; space: Space; week: string | null; isOpen: boolean; onClose: () => void }) {
  const { tr } = useI18n();
  const add = useAdd();
  const prefs = usePrefs();
  const clock = useNow();
  const today = isoFromMs(clock);
  const of = (start: string) => weekPictureOf(s, space, start, keptLog(s), clock);
  // Weeks begin where the one it was opened from begins: the calendar's own first day, or a Monday.
  const first = week ? (new Date(`${week}T12:00`).getDay() as 0 | 1 | 6) : weekStartDay(prefs);
  const running = startOfWeek(today, first), coming = addDays(running, 7);
  // Opened with no week in mind, on a Sunday evening: this one has nothing left to look forward to, the next one has.
  const [start, setStart] = useState(() => week ?? (!isAhead(of(running)) && isAhead(of(coming)) ? coming : running));
  // What is added from here begins on a day that is left: this week's Monday may be last month's.
  const from = start < today ? today : start;
  const [written, setWritten] = useState<string[]>([]);
  // Drawn again only when something on it changed, not with every change in the app.
  const now = JSON.stringify(of(start));
  const pic = useMemo<ReturnType<typeof of>>(() => JSON.parse(now), [now]);
  // The names that found room on the one that was drawn last.
  const named = useRef<string[]>([]);
  const [left, setLeft] = useState(0);
  const draw = useCallback(async ({ dark, shape }: CardLook) => {
    const { weekCardFile } = await import("@/lib/weekCard");
    const card = await weekCardFile({ week: pic, written, dark, shape });
    named.current = card.named;
    setLeft(pic.plans.filter((p) => written.includes(p.id)).length - card.named.length);
    return card.file;
  }, [pic, written]);
  const leave = (then?: () => void) => { onClose(); then?.(); };
  // Before the picture, not under it: whoever shares at once would send one that knows only half of us.
  const silent = pic.silent.length > 0 && tr("Nothing marked for these days yet: {names}. Until then the picture can’t say when you’re all free.", { names: pic.silent.map((id) => memberName(s, id)).join(", ") });
  // My own days are in already: then it is the others' turn, or there is no time together yet, and only a plan is mine to add.
  const isMine = !pic.silent.includes(ME);
  const waiting = isMine && (silent || tr("You’re not all free at the same time yet, and what only one of you has on stays off the picture. Add a plan, and there is a picture to share."));

  return (
    <ShareCardSheet
      isOpen={isOpen}
      onClose={onClose}
      title={tr("Share your week")}
      about={`${spaceLabel(space)}, ${weekRange(pic)}`}
      draw={draw}
      alt={() => weekAlt(pic, named.current)}
      isNameless
      hasStory
      text={weekShareText()}
      link={WEEK_LINK}
      linkLabel={tr("Copy wecanwhen.app")}
      onSent={() => countWave1("week_picture_shared")}
      top={(
        <>
          {(start === running || start === coming) && (
            <FitSegmented
              label={tr("Which week")}
              value={start}
              onChange={(v) => { haptic("select"); setStart(v); }}
              options={[{ value: running, label: tr("This week") }, { value: coming, label: tr("Next week") }]}
            />
          )}
          {silent && !pic.isEmpty && <Text type="supporting" color="secondary" textWrap="pretty" className="card-note">{silent}</Text>}
          {pic.hasMineUnder && <Text type="supporting" color="secondary" textWrap="pretty" className="card-note">{tr("The picture only knows what everyone can see. Check your own plans before you share it.")}</Text>}
        </>
      )}
      options={(
        <>
          {pic.plans.length > 0 && (
            <VStack gap={2} role="group" aria-label={tr("Write a plan’s name on it")}>
              <Text weight="medium">{tr("Write a plan’s name on it")}</Text>
              <HStack gap={2} wrap="wrap">
                {pic.plans.map((p) => (
                  <ToggleButton
                    key={p.id}
                    label={`${fmtWeekdayShort(pic.days[p.col])}: ${p.title}`}
                    size="md"
                    isPressed={written.includes(p.id)}
                    onPressedChange={(on) => { haptic("select"); setWritten((w) => (on ? [...w, p.id] : w.filter((x) => x !== p.id))); }}
                  />
                ))}
              </HStack>
              {left > 0 && <Text type="supporting" color="secondary" textWrap="pretty">{tr("Not every name fits. The rest stand as “{more}”.", { more: tr("+ {n} more", { n: left }) })}</Text>}
            </VStack>
          )}
        </>
      )}
      empty={pic.isEmpty && (
        <VStack gap={3}>
          <Text color="secondary" textWrap="pretty">{waiting || tr("Nothing here yet. Paint when you’re free or busy, or add a plan, and there is a picture to share.")}</Text>
          <HStack gap={2} wrap="wrap">
            {!waiting && <Button variant="primary" label={tr("Paint my days")} icon={<Icon icon={glyph("pencil")} />} href={`/app/paint?space=${space.id}&day=${from}`} onClick={() => leave()} />}
            <Button variant={waiting ? "primary" : "secondary"} label={tr("Add plan")} icon={<Icon icon={glyph("plus")} />} onClick={() => leave(() => add("event", { spaceId: space.id, date: from }))} />
          </HStack>
        </VStack>
      )}
      note={tr("Made on this phone. It doesn’t say who is busy, and shows a plan’s name only if you tap it.")}
    />
  );
}
