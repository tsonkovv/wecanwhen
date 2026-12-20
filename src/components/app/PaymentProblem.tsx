"use client";
/**
 * Failed renewal banner (WCW-D117, dunning plan D5): only the person who pays
 * sees it, on Today and the Pro page. One button, "Update card", opens Stripe's
 * card form directly; Stripe retries the payment with the new card. Other
 * members never see anything about money (the server sends them no details).
 */
import { useState } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { VStack } from "@astryxdesign/core/VStack";
import { billingEnv, createPortal, paymentProblemCopy } from "@/lib/billing";
import { useAccount } from "@/lib/cloud/auth";
import { fmtDayShort } from "@/lib/dates";
import { tr } from "@/lib/i18n";
import { usePaymentProblems, type PaymentProblem } from "@/lib/proSpaces";

/** @param spaceId show only that space's problem (otherwise every space you pay for). */
export function PaymentProblems({ spaceId }: { spaceId?: string }) {
  const all = usePaymentProblems();
  const shown = spaceId ? all.filter((p) => p.spaceId === spaceId) : all;
  if (!shown.length) return null;
  return (
    <VStack gap={3}>
      {shown.map((p) => <ProblemBanner key={p.spaceId} p={p} />)}
    </VStack>
  );
}

function ProblemBanner({ p }: { p: PaymentProblem }) {
  const { session } = useAccount();
  const [now] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const env = billingEnv();
  const copy = paymentProblemCopy(p, now, fmtDayShort);
  const update = async () => {
    if (!session?.access_token) return;
    setBusy(true);
    setErr("");
    try {
      window.location.assign(await createPortal(env, session.access_token, "payment_method_update"));
    } catch (x) {
      setErr(x instanceof Error ? x.message : tr("Billing could not be opened. Please try again."));
      setBusy(false);
    }
  };
  return (
    <div data-testid="payment-problem" role="status">
      <Banner
        status={copy.ended ? "error" : "warning"}
        title={copy.title}
        description={err || copy.description}
        collapsible={false}
        endContent={env.enabled && session?.access_token
          ? <Button variant="primary" size="sm" label={tr("Update card")} isDisabled={busy} onClick={update} />
          : undefined}
      />
    </div>
  );
}
