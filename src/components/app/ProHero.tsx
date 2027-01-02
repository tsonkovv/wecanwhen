"use client";
/**
 * The first screen of the Pro page (WCW-252). The page opened with "More room for your people." and a
 * list; the free week came 1,000 px down and the price 1,600. Now: the question people come with, what
 * the answer looks like, the free week and the price, and a plain way out, before anybody scrolls.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Selector } from "@astryxdesign/core/Selector";
import { Skeleton } from "@astryxdesign/core/Skeleton";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { DayStrip } from "@/components/app/DayStrip";
import { TimelineTracks } from "@/components/app/TimelineTracks";
import { useStartTrial } from "@/components/app/useStartTrial";
import type { BillingCurrency } from "@/lib/billing";
import { countProStep, proExperimentBuildFlag, useProExperiment } from "@/lib/cloud/proExperiment";
import { fmtDateUntil, fmtTimeShort, isoFromMs } from "@/lib/dates";
import { trialDays } from "@/lib/domain/proCheckout";
import { TRIAL_DAYS } from "@/lib/domain/proExperiment";
import { list, useI18n } from "@/lib/i18n";
import { notJoined, othersWithAccount } from "@/lib/people";
import { markReturnToPro, useYearlyDeal } from "@/lib/planIntent";
import { proExample } from "@/lib/proExample";
import { useProSpaces } from "@/lib/proSpaces";
import { useAppState } from "@/lib/store";
import { prefersReducedMotion } from "@/lib/prefs";
import "./pro-hero.css";

/** Brings the plans into view: "See the plans", "Keep Pro". */
export function showPlans() {
  document.getElementById("pro-plans")?.scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" });
}

/** The question, and a day that answers it. */
export function ProPitch() {
  const { tr, trNode, lang } = useI18n();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the labels follow the language
  const x = useMemo(() => proExample(), [lang]);
  const [from, to, best] = [x.gaps[0].start, x.gaps[0].end, x.best].map(fmtTimeShort);
  return (
    <VStack gap={4}>
      <VStack gap={2}>
        <Heading level={1} type="display-3" textWrap="balance">{tr("When’s our next evening?")}</Heading>
        <Text color="secondary" textWrap="pretty">{tr("Pro puts everyone’s day on one line, marks the best hour and can tell you when your free time lines up.")}</Text>
      </VStack>
      <Card padding={3}>
        <div role="img" aria-label={tr("Example: one works nights, one works days. Both are free from {from} to {to}, and {best} is marked as the best hour.", { from, to, best })}>
          <VStack gap={3}>
            <Text type="supporting" color="secondary">{tr("Example: one works nights, one works days")}</Text>
            <TimelineTracks start={x.start} end={x.end} gaps={x.gaps} rows={x.rows} />
            <HStack gap={2} vAlign="center" wrap="wrap">
              <Badge variant="success" label={tr("Golden hour")} />
              <Text hasTabularNumbers>{trNode("{time}, dinner before the night shift", { time: <strong>{best}</strong> })}</Text>
            </HStack>
          </VStack>
        </div>
      </Card>
    </VStack>
  );
}

/** What a year costs, said once and only when it is known; the line keeps its place until then. */
function PriceLine({ currency, after }: { currency: BillingCurrency; /** After a free week, or right away. */ after: boolean }) {
  const { tr } = useI18n();
  const { deal, state } = useYearlyDeal(currency);
  if (state === "loading") return <div className="pro-price-line" aria-hidden><Skeleton width="100%" height={16} radius={1} /><Skeleton width="60%" height={16} radius={1} index={1} /></div>;
  const v = deal && { price: deal.price, month: deal.perMonth };
  return (
    <Text type="supporting" color="secondary" textWrap="pretty" className="pro-price-line">
      {!v ? tr("One payment covers everyone in the space, not one per person.")
        : after ? tr("To keep it after that: {price} a year, about {month} a month. One payment covers everyone in the space.", v)
        : tr("{price} a year, about {month} a month. One payment covers everyone in the space.", v)}
    </Text>
  );
}

/**
 * What can be done right now, one button: start the free week, sign in for it, make a space for it,
 * or see the plans. While the free week runs: until when, and how to keep it.
 */
export function ProStart({ ready, signedIn, space, spaces, member, named, onSpace, currency }: {
  /** The account and its spaces have been read. */
  ready: boolean;
  signedIn: boolean;
  /** The shared space Pro would be for; null when this person runs none. */
  space: { id: string; name: string } | null;
  /** All of them: with more than one, the person sees and picks which. */
  spaces: { id: string; name: string }[];
  /** The shared space on Free that somebody else runs, when this person runs none. */
  member: { id: string; name: string } | null;
  /** Say which space the free days are for: this person has Pro somewhere already. */
  named: boolean;
  onSpace: (id: string) => void;
  currency: BillingCurrency;
}) {
  const { tr, trn } = useI18n();
  const router = useRouter();
  const { state, asked } = useProExperiment(space?.id);
  const paid = useProSpaces().has(space?.id ?? "") && !state?.trial?.active;
  const [now] = useState(() => Date.now());
  const t = trialDays(state, paid, now);
  const trial = useStartTrial(space?.id ?? "", space?.name ?? "", t?.days ?? TRIAL_DAYS);
  // The free week comes once per space and starts at once, so it says who isn't there yet (WCW-252).
  const own = useAppState()?.spaces.find((x) => x.id === space?.id);
  const alone = own && !othersWithAccount(own).size ? notJoined(own).map((m) => m.name) : [];
  const offer = !!t && !t.running;
  const variant = state?.variant;
  useEffect(() => {
    if (offer) countProStep(variant, "trial_offer_shown");
  }, [offer, variant]);

  // The button would change under the thumb: wait until it is known which one it is.
  if (!ready || (signedIn && space && !asked)) return <Skeleton width="100%" height={52} radius={4} />;
  const which = space && spaces.length > 1 && (
    <Selector label={tr("Space")} value={space.id} onChange={(v) => v && onSpace(v)} options={spaces.map((x) => ({ value: x.id, label: x.name }))} presentation="adaptive" />
  );

  const stay = <Button variant="ghost" width="100%" label={tr("Stay on Free")} onClick={() => router.push("/app")} />;
  if (!signedIn) {
    return (
      <VStack gap={2}>
        <Button variant="primary" size="lg" width="100%" label={proExperimentBuildFlag ? tr("Sign in to try Pro free") : tr("Sign in to get Pro")} href="/app/you" onClick={markReturnToPro} />
        {proExperimentBuildFlag && <Text weight="semibold" justify="center" textWrap="balance">{trn(TRIAL_DAYS, "Free for {n} day in any shared space. No card.", "Free for {n} days in any shared space. No card.")}</Text>}
        <PriceLine currency={currency} after={proExperimentBuildFlag} />
        {stay}
      </VStack>
    );
  }
  // Half of every couple: the space is the other one's. Sending them to make a second one was wrong (WCW-252).
  if (!space && member) return <MemberStart space={member} currency={currency} stay={stay} />;
  if (!space) {
    return (
      <VStack gap={2}>
        <Button variant="primary" size="lg" width="100%" label={tr("Create a shared space")} href="/app/spaces" />
        <Text type="supporting" color="secondary" textWrap="pretty">{tr("Pro is bought for a shared space you own or help run. Create your own, or ask the owner of one to make you an admin.")}</Text>
      </VStack>
    );
  }
  if (t?.running) {
    return (
      <Card padding={4}>
        <VStack gap={3}>
          {which}
          <Text weight="semibold">{tr("Pro is on in {space} until {date}", { space: space.name, date: fmtDateUntil(isoFromMs(t.endsAt)) })}</Text>
          <DayStrip t={t} />
          <Text type="supporting" color="secondary" textWrap="pretty">{tr("Then {space} goes back to Free. You keep everything you made; only the Pro extras pause.", { space: space.name })}</Text>
          <Button variant="primary" size="lg" width="100%" label={tr("Keep Pro")} onClick={showPlans} />
          <PriceLine currency={currency} after={false} />
        </VStack>
      </Card>
    );
  }
  return (
    <VStack gap={2}>
      {which}
      {named && !which && t && <Text type="label">{tr("Try Pro free in {space}", { space: space.name })}</Text>}
      {t && alone.length > 0 && <Text type="supporting" color="secondary" textWrap="pretty" data-testid="trial-alone">{trn(alone.length, "{names} hasn’t joined yet: the free days start now.", "{names} haven’t joined yet: the free days start now.", { names: list(alone) })}</Text>}
      {t ? (
        <>
          <Button variant="primary" size="lg" width="100%" label={trial.busy ? tr("Starting…") : trn(t.days, "Try Pro free for {n} day", "Try Pro free for {n} days")} isLoading={trial.busy}
            // The question on top is answered in Find time, so that is where the first free day starts.
            onClick={() => trial.start(() => router.push("/app/find-time"))} />
          {trial.error && <div role="alert"><Banner status="error" title={trial.error} /></div>}
        </>
      ) : (
        <Button variant="primary" size="lg" width="100%" label={tr("See the plans")} onClick={showPlans} />
      )}
      {/* The price right under the button: on a small phone it went behind the tab bar in four languages. */}
      <PriceLine currency={currency} after={!!t} />
      {t && <Text weight="semibold" justify="center" textWrap="balance">{tr("No card. No automatic charge.")}</Text>}
      {stay}
    </VStack>
  );
}

/** Pro is bought by whoever runs the space; say so with its name instead of a button that can't work. */
export function OwnerTurnsOn({ spaces }: { spaces: string[] }) {
  const { tr } = useI18n();
  return <Text textWrap="pretty">{tr("Pro in {space} can be switched on by its owner or an admin.", { space: list(spaces) })}</Text>;
}

/** For somebody whose shared space is run by the other one: is Pro on there, who can switch it on, what it costs. */
function MemberStart({ space, currency, stay }: { space: { id: string; name: string }; currency: BillingCurrency; stay: ReactNode }) {
  const { tr } = useI18n();
  const { state, asked } = useProExperiment(space.id);
  const [now] = useState(() => Date.now());
  const t = trialDays(state, false, now);
  if (!asked) return <Skeleton width="100%" height={52} radius={4} />;
  return (
    <VStack gap={2}>
      <Card padding={4}>
        <VStack gap={3}>
          {t?.running && <><Text weight="semibold">{tr("Pro is on in {space} until {date}", { space: space.name, date: fmtDateUntil(isoFromMs(t.endsAt)) })}</Text><DayStrip t={t} /></>}
          <OwnerTurnsOn spaces={[space.name]} />
        </VStack>
      </Card>
      <PriceLine currency={currency} after={false} />
      {stay}
    </VStack>
  );
}

/** What happens in the free days, with the dates. Below the first screen, for whoever wants to know before tapping. */
export function ProFreeWeek({ space }: { space: { id: string; name: string } }) {
  const { tr, trn } = useI18n();
  const { state } = useProExperiment(space.id);
  const paid = useProSpaces().has(space.id);
  const [now] = useState(() => Date.now());
  const t = trialDays(state, paid, now);
  if (!t || t.running) return null;
  return (
    <Card padding={4}>
      <VStack gap={3}>
        <Text weight="semibold">{tr("How the free trial works")}</Text>
        <DayStrip t={t} />
        <Text type="supporting" color="secondary" textWrap="pretty">{trn(t.days, "Everyone in {space} gets Pro for {n} day. When it ends you keep everything you made; only the Pro extras pause.", "Everyone in {space} gets Pro for {n} days. When it ends you keep everything you made; only the Pro extras pause.", { space: space.name })}</Text>
      </VStack>
    </Card>
  );
}
