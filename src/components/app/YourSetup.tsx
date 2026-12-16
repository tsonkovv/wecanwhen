"use client";
/**
 * "Your setup" on the You screen (WCW-116, brain T-056): a short list of what
 * makes the app work better for you (your picture, someone invited, alerts, the
 * Home Screen), with progress. Each step ticks itself off with the green "done"
 * moment the first time you come back after doing it, and the last one gets the
 * full burst; then the card leaves for good. Moments come from the shared layer
 * (WCW-100): no motion of its own. Reduced motion: the haptic only.
 */
import { useEffect, useRef, useState } from "react";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { List, ListItem } from "@astryxdesign/core/List";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { RowIcon } from "@/components/app/AccountPrivacy";
import { glyph } from "@/components/ui/glyph";
import { useUndoToast } from "@/components/ui/kit";
import { celebrate } from "@/lib/celebrate";
import { allDone, newlyDone, parseSeen, setupSteps, type SetupFacts, type SetupStepId } from "@/lib/domain/setupSteps";
import { useI18n } from "@/lib/i18n";
import { moment } from "@/lib/moments";

const KEY = "wcw-setup";
const ICON = { picture: "camera", invite: "users", alerts: "bell", home: "download" } as const;
/** Time between two ticks when several steps got done since the last visit. */
const STAGGER_MS = 260;

function readSeen() {
  try { return parseSeen(localStorage.getItem(KEY)); } catch { return { seen: null, finished: false }; }
}
function writeSeen(seen: SetupStepId[], finished: boolean) {
  try { localStorage.setItem(KEY, JSON.stringify({ seen, finished })); } catch {}
}

type SetupRecord = ReturnType<typeof readSeen>;
/** What this device remembers, read once per visit (You and the card read it at the same moment). */
export const readSetupRecord = (): SetupRecord => (typeof window === "undefined" ? { seen: null, finished: false } : readSeen());

/** Whether the card shows; You hides its own rows for the same steps meanwhile (design gate on #224). */
export function setupCardShows(facts: SetupFacts, record: SetupRecord): boolean {
  // Finished on an earlier visit, or all done before the card ever showed: nothing to set up.
  return !(record.finished || (record.seen === null && allDone(setupSteps(facts))));
}

export function YourSetup(facts: SetupFacts) {
  const { tr } = useI18n();
  const toast = useUndoToast();
  const steps = setupSteps(facts);
  const done = steps.filter((s) => s.done).length;
  const [record] = useState(readSetupRecord);
  const card = useRef<HTMLDivElement>(null);
  const played = useRef(false);
  const label: Record<SetupStepId, string> = {
    picture: tr("Choose your picture"),
    invite: tr("Invite someone to a space"),
    alerts: tr("Turn on alerts"),
    home: tr("Install on your phone"),
  };
  // The toast names what just got done; the card already shows the count (design gate on #224).
  const doneText: Record<SetupStepId, string> = {
    picture: tr("Your picture is in"),
    invite: tr("Someone is in a space with you"),
    alerts: tr("Alerts are on"),
    home: tr("WeCanWhen is on your phone"),
  };
  // Alerts are read from the phone after the first paint: wait for the answer
  // so a step isn't celebrated, or left out, on a guess.
  const settled = facts.alerts !== null;
  const key = steps.map((s) => `${s.id}:${s.done ? 1 : 0}`).join(",");

  useEffect(() => {
    if (!settled || played.current || record.finished) return;
    played.current = true;
    const fresh = newlyDone(steps, record.seen);
    const complete = allDone(steps);
    writeSeen(steps.filter((s) => s.done).map((s) => s.id), complete && (fresh.length > 0 || record.seen !== null));
    fresh.forEach((id, i) => {
      window.setTimeout(() => moment("done", card.current?.querySelector(`[data-setup="${id}"] .setup-tick`) ?? null), 300 + i * STAGGER_MS);
    });
    if (!fresh.length) return;
    window.setTimeout(() => {
      if (complete) { celebrate(card.current); toast(tr("Your setup is done")); }
      else toast(doneText[fresh[fresh.length - 1]]);
    }, 300 + fresh.length * STAGGER_MS);
    // Plays once per visit, for what the visit found.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settled, key]);

  if (!setupCardShows(facts, record)) return null;

  return (
    <Card padding={0} ref={card} data-testid="your-setup">
      <VStack gap={2} padding={4} paddingBlockEnd={1}>
        <HStack gap={2} vAlign="center" hAlign="between">
          <Heading level={2}>{tr("Your setup")}</Heading>
          <Text type="supporting" color="secondary" className="tnum">{tr("{done} of {total} done", { done, total: steps.length })}</Text>
        </HStack>
        <ProgressBar label={tr("Your setup")} isLabelHidden value={(done / steps.length) * 100} />
      </VStack>
      <List hasDividers>
        {steps.map((s) => (
          <ListItem
            key={s.id}
            data-setup={s.id}
            href={s.done ? undefined : s.href}
            startContent={s.done
              ? <span className="setup-tick you-row-icon is-done" aria-hidden="true"><Icon icon={glyph("checkCircle")} /></span>
              : <span className="setup-tick"><RowIcon name={ICON[s.id]} /></span>}
            label={<Text weight="semibold" color={s.done ? "secondary" : undefined}>{label[s.id]}</Text>}
            endContent={s.done ? undefined : <Icon icon="chevronRight" color="secondary" />}
          />
        ))}
      </List>
    </Card>
  );
}
