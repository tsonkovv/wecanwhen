"use client";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Icon } from "@astryxdesign/core/Icon";
import { List, ListItem } from "@astryxdesign/core/List";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useEffect, useState } from "react";
import { ProOffer } from "@/components/app/ProOffer";
import { ProTrialCard } from "@/components/app/ProExperiment";
import { useBillingSession } from "@/lib/cloud/billingSession";
import { glyph } from "@/components/ui/glyph";
import { ME, useAppState } from "@/lib/store";
import { PLAN_LIMITS } from "@/lib/domain/entitlements";
import { list, tr, useI18n } from "@/lib/i18n";

// Only what is built and enforced on the server is listed as included (WCW-010).
const included = () => [
  tr("Up to {pro} people in the space (Free: up to {free})", { pro: PLAN_LIMITS.pro.membersPerSharedSpace, free: PLAN_LIMITS.free.membersPerSharedSpace }),
  tr("Doesn’t count toward your 2 free shared spaces"),
  tr("Day by day: the hour you’re all free, nights included"),
  tr("To-dos with a time, place, notes or just for you"),
  tr("A shared monthly budget that updates live"),
  tr("Arrange Today your way"),
  tr("More alerts: to-dos, free together, shopping, your own quiet hours"),
  tr("Everyone in the space benefits, not just you"),
];
const planned = () => [tr("Advanced shift patterns and availability rules"), tr("Meal plans and pantry"), tr("Detailed budgets and exports")];

/** After Stripe Checkout, re-read status every 5 s for up to a minute until the webhook has switched Pro on. */
function useConfirmPoll(): { key: number; waitingFor: string | null } {
  const [key, setKey] = useState(0);
  const [waitingFor, setWaitingFor] = useState<string | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("checkout") !== "success") return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once after hydration (static export has no request)
    setWaitingFor(q.get("space") ?? "");
    let n = 0;
    const t = window.setInterval(() => {
      n += 1;
      setKey((k) => k + 1);
      if (n >= 12) window.clearInterval(t);
    }, 5000);
    return () => window.clearInterval(t);
  }, []);
  return { key, waitingFor };
}

/** The space the trial card offers: the one "See Pro" came from, else the first the person can upgrade. */
function useTrialCandidate(spaces: { id: string; name: string }[] | undefined) {
  const [wanted, setWanted] = useState<string | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once after hydration (static export has no request)
    setWanted(new URLSearchParams(window.location.search).get("space"));
  }, []);
  return spaces?.find((s) => s.id === wanted) ?? spaces?.[0] ?? null;
}

export function ProContent() {
  useI18n();
  const poll = useConfirmPoll();
  const billing = useBillingSession(poll.key);
  // While checkout is off there is no billing session: offer the trial for shared spaces this person owns (the server re-checks).
  const s = useAppState();
  const owned = s?.spaces.filter((x) => x.kind !== "personal" && x.owner === ME).map((x) => ({ id: x.id, name: x.name }));
  const trialSpace = useTrialCandidate(billing.session?.upgradableSpaces ?? owned);
  const confirmed = poll.waitingFor !== null && billing.proSpaces.some((s) => !poll.waitingFor || s.id === poll.waitingFor);
  return (
    <VStack gap={5}>
      <VStack gap={2} hAlign="center">
        <img src="/brand/icon.svg" alt="" width={64} height={64} />
        <Heading level={1} type="display-3" justify="center">WeCanWhen Pro</Heading>
        <Text color="secondary" justify="center">{tr("More room for your people.")}</Text>
      </VStack>
      <Banner status="info" title={tr("Pay for one space, not per person")} description={tr("Pro applies to one shared space you choose, and everyone in it benefits.")} />
      <Text type="label">{tr("Included")}</Text>
      <Card padding={0}>
        <List hasDividers>
          {included().map((b) => <ListItem key={b} startContent={<Icon icon={glyph("checkCircle")} color="success" />} label={<Text textWrap="pretty">{b}</Text>} />)}
        </List>
      </Card>
      <Text type="supporting" color="secondary">{tr("Planned for Pro later: {list}.", { list: planned().join(" · ") })}</Text>
      {billing.proSpaces.length > 0 && (
        <Banner
          status="success"
          title={confirmed ? tr("Pro is on") : tr("You have Pro")}
          description={billing.proSpaces.length > 1
            ? tr("Pro is on in {spaces}. Everyone in these spaces can now add up to {n} people.", { spaces: list(billing.proSpaces.map((s) => s.name)), n: PLAN_LIMITS.pro.membersPerSharedSpace })
            : tr("Pro is on in {spaces}. Everyone in it can now add up to {n} people.", { spaces: billing.proSpaces[0].name, n: PLAN_LIMITS.pro.membersPerSharedSpace })}
        />
      )}
      {billing.error && <Banner status="error" title={billing.error} />}
      {trialSpace && <ProTrialCard spaceId={trialSpace.id} spaceName={trialSpace.name} />}
      <ProOffer session={billing.session} signedIn={billing.signedIn} />
      <Button variant="secondary" width="100%" label={tr("Back to Today")} href="/app" />
    </VStack>
  );
}
