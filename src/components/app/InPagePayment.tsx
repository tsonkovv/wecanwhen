"use client";
/**
 * In-page payment (WCW-130): Stripe's Contact details and Payment Elements on our
 * own Pro page, backed by a Checkout Session with ui_mode "elements". Card data
 * stays inside Stripe's iframes; we only hold the session's client secret.
 * After paying, Stripe sends the buyer to the session's return URL
 * (/app/pro?checkout=success), the same place hosted Checkout returns to.
 */
import { useEffect, useRef, useState } from "react";
import type { StripeCheckoutLoadActionsSuccess } from "@stripe/stripe-js";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { tr } from "@/lib/i18n";

type Status = "loading" | "ready" | "paying" | "failed";

export function InPagePayment({
  publishableKey,
  clientSecret,
  email,
  price,
  requestLine,
  onBack,
}: {
  publishableKey: string;
  /** Asked once, on mount: the server creates the Checkout Session. */
  clientSecret: () => Promise<string>;
  /** Prefills the receipt email; the buyer can change it. */
  email?: string | null;
  price: string;
  /** The buyer's request to start Pro now (withdrawalRequestLine), shown right above Pay. */
  requestLine: string;
  onBack: () => void;
}) {
  const contactRef = useRef<HTMLDivElement>(null);
  const paymentRef = useRef<HTMLDivElement>(null);
  const actions = useRef<StripeCheckoutLoadActionsSuccess | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [canConfirm, setCanConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The secret is asked for once per mount, even when React re-renders with a new function.
  const ask = useRef(clientSecret);

  useEffect(() => {
    let live = true;
    const destroy: (() => void)[] = [];
    const fail = (message: string) => {
      if (!live) return;
      setError(message);
      setStatus("failed");
    };
    (async () => {
      // "pure" loads Stripe.js only now, when the buyer opens the form, never on other pages.
      const { loadStripe } = await import("@stripe/stripe-js/pure");
      const stripe = await loadStripe(publishableKey);
      if (!live) return;
      if (!stripe) return fail(tr("Checkout could not be opened. Please try again."));
      const checkout = stripe.initCheckoutElementsSdk({
        clientSecret: ask.current(),
        elementsOptions: {
          appearance: {
            theme: "stripe",
            variables: { colorPrimary: "#3F2766", colorText: "#2E1649", borderRadius: "12px", fontFamily: "system-ui, sans-serif" },
          },
        },
        ...(email ? { defaultValues: { email } } : {}),
      });
      checkout.on("change", (s) => live && setCanConfirm(s.canConfirm));
      const contact = checkout.createContactDetailsElement();
      const payment = checkout.createPaymentElement();
      destroy.push(() => contact.destroy(), () => payment.destroy());
      if (contactRef.current) contact.mount(contactRef.current);
      if (paymentRef.current) payment.mount(paymentRef.current);
      const loaded = await checkout.loadActions();
      if (!live) return;
      if (loaded.type === "error") return fail(loaded.error.message || tr("Checkout could not be opened. Please try again."));
      actions.current = loaded.actions;
      setCanConfirm(loaded.actions.getSession().canConfirm);
      setStatus("ready");
    })().catch((e: unknown) => fail(e instanceof Error && e.message ? e.message : tr("Checkout could not be opened. Please try again.")));
    return () => {
      live = false;
      for (const d of destroy) d();
    };
  }, [publishableKey, email]);

  async function pay() {
    if (!actions.current) return;
    setStatus("paying");
    setError(null);
    const r = await actions.current.confirm();
    // On success Stripe redirects to the return URL; nothing more to do here.
    if (r.type === "error") {
      setError(r.error.message || tr("Something went wrong. Please try again."));
      setStatus("ready");
    }
  }

  return (
    <VStack gap={3}>
      <div ref={contactRef} />
      <div ref={paymentRef} />
      {error && <div role="alert"><Banner status="error" title={error} /></div>}
      {status !== "failed" && <Text type="supporting" color="secondary" textWrap="pretty" id="withdrawal-request">{requestLine}</Text>}
      {status !== "failed" && (
        <Button
          variant="primary"
          size="lg"
          width="100%"
          label={status === "paying" ? tr("Paying…") : tr("Pay {price}", { price })}
          isLoading={status === "loading" || status === "paying"}
          isDisabled={status !== "ready" || !canConfirm}
          onClick={pay}
        />
      )}
      <Button variant="secondary" width="100%" label={tr("Back to plans")} isDisabled={status === "paying"} onClick={onBack} />
    </VStack>
  );
}
