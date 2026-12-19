"use client";
/**
 * Sunday minute (WCW-160, App v2 brief): an opt-in weekly check on Today. Offered
 * once on a Sunday; with a yes, every Sunday it asks for one plan for the coming
 * week, using the best shared free time it already knows. Steps aside once a plan
 * is in. No alerts: it waits on Today. Switch it in Settings.
 */
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { StackItem } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { Tile } from "@/components/ui/kit";
import { useAdd } from "@/components/app/add/AddSheet";
import { addDays, atLocal, fmtDayShort, isoFromMs, parseISODate } from "@/lib/dates";
import { plansAhead, sundayStep } from "@/lib/domain/sundayMinute";
import { nextSharedTime } from "@/lib/plan";
import { togetherLine } from "@/lib/togetherLine";
import { haptic, setPrefs, usePrefs } from "@/lib/prefs";
import { ME, type State } from "@/lib/store";
import { tr } from "@/lib/i18n";

export function SundayMinute({ s, now, today }: { s: State; now: number; today: string }) {
  const prefs = usePrefs();
  const add = useAdd();
  const shared = s.spaces.filter((sp) => sp.kind !== "personal" && sp.members.some((m) => m.id !== ME));
  const ahead = plansAhead(s.events, new Set(shared.map((sp) => sp.id)), atLocal(addDays(today, 1), "00:00"));
  const step = sundayStep({ today, weekday: parseISODate(today).getDay(), pref: prefs.sundayMinute, done: prefs.sundayDone, hasCompany: shared.length > 0, plansAhead: ahead.length });
  if (!step) return null;

  const done = () => { haptic("soft"); setPrefs({ sundayDone: today }); };
  const next = step === "pick" ? nextSharedTime(s) : null;
  const line = next ? togetherLine(next.space.members.filter((m) => m.id !== ME).map((m) => m.name), next.window, now) : null;
  const spaceId = next?.space.id ?? (shared.length === 1 ? shared[0].id : undefined);

  return (
    <Card padding={4} elevation="low" data-testid="sunday-minute">
      <HStack gap={3} vAlign="start">
        <Tile hue="purple"><Icon icon={glyph(step === "set" ? "calendarCheck" : "clock")} /></Tile>
        <StackItem size="fill">
          <VStack gap={3}>
            {step === "offer" && (
              <>
                <VStack gap={1}>
                  <Text weight="semibold">{tr("A Sunday minute?")}</Text>
                  <Text type="supporting" color="secondary" textWrap="pretty">{tr("Every Sunday, one minute here to pick one plan for the week with your people. No alerts.")}</Text>
                </VStack>
                <HStack gap={2} wrap="wrap">
                  <Button variant="primary" label={tr("Yes, every Sunday")} onClick={() => { haptic("tap"); setPrefs({ sundayMinute: true }); }} />
                  <Button variant="secondary" label={tr("No thanks")} onClick={() => { haptic("soft"); setPrefs({ sundayMinute: false }); }} />
                </HStack>
              </>
            )}
            {step === "pick" && (
              <>
                <VStack gap={1}>
                  <Text weight="semibold">{tr("Your Sunday minute")}</Text>
                  <Text type="supporting" color="secondary" textWrap="pretty">{line ? `${line} ${tr("Make it the plan for this week?")}` : tr("Pick one plan for this week. Find a time, or let everyone vote.")}</Text>
                </VStack>
                <HStack gap={2} wrap="wrap">
                  {next
                    ? <Button variant="primary" label={tr("Plan it")} icon={<Icon icon={glyph("plus")} />} onClick={() => add("event", { date: isoFromMs(next.window.start), spaceId: next.space.id })} />
                    : <Button variant="primary" label={tr("Find time")} href="/app/find-time" />}
                  <Button variant="secondary" label={tr("Ask with a poll")} icon={<Icon icon={glyph("poll")} />} onClick={() => add("poll", spaceId ? { spaceId } : undefined)} />
                </HStack>
              </>
            )}
            {step === "set" && (
              <VStack gap={1} role="status">
                <Text weight="semibold">{tr("This week has a plan")}</Text>
                <Text type="supporting" color="secondary" textWrap="pretty">{`${ahead[0].title} · ${fmtDayShort(ahead[0].start)}`}</Text>
              </VStack>
            )}
          </VStack>
        </StackItem>
        {step !== "offer" && <IconButton label={tr("Done for this Sunday")} icon={<Icon icon={glyph("x")} />} variant="ghost" size="md" onClick={done} />}
      </HStack>
    </Card>
  );
}
