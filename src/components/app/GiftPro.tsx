"use client";
/**
 * Gift Pro (WCW-165, WCW-D100): give a founding year or founding lifetime of
 * Pro, see your gift codes, and put a code on one of your shared spaces.
 * Prices come from the same ladder and server count as the Pro page; Stripe
 * Checkout shows the final amount.
 */
import { useCallback, useEffect, useState } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { SelectableCard } from "@astryxdesign/core/SelectableCard";
import { SelectableCardGroup } from "@astryxdesign/core/SelectableCardGroup";
import { Selector } from "@astryxdesign/core/Selector";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import "@/components/ui/refine.css";
import { BackLink } from "@/components/ui/BackLink";
import { billingEnv, foundingOffers, foundingPrices, getFoundingStatus, visitorCurrency, type BillingCurrency, type FoundingStatus } from "@/lib/billing";
import { useBillingSession } from "@/lib/cloud/billingSession";
import { cloud } from "@/lib/cloud/client";
import { cleanCode, codeFromHash, createGiftCheckout, formatCode, giftLink, giftsOn, redeemMessage, redeemRefusal, type GiftKind, type MyGift } from "@/lib/gift";
import { activeLang, formatLocale, tr } from "@/lib/i18n";
import { haptic } from "@/lib/prefs";
import { spaceLabelById } from "@/lib/spaceName";
import { useAppState } from "@/lib/store";
import { showToast } from "@/components/ui/toast";

const shortDate = (iso: string) => new Date(iso).toLocaleDateString(formatLocale(), { day: "numeric", month: "short", year: "numeric" });

function GiftRow({ g }: { g: MyGift }) {
  const link = giftLink(window.location.origin, g.code);
  const share = async () => {
    haptic("soft");
    const text = tr("A gift for you: WeCanWhen Pro. Open the link and pick your shared space.");
    if (navigator.share) {
      try { await navigator.share({ text, url: link }); return; } catch { /* closed: fall back to copy */ }
    }
    await navigator.clipboard?.writeText(`${text} ${link}`).catch(() => {});
    showToast({ body: tr("Link copied") });
  };
  const state = g.refunded ? tr("Refunded") : g.redeemed ? tr("Used {date}", { date: shortDate(g.redeemed_at!) }) : tr("Not used yet");
  return (
    <Card padding={3} className="gift-ticket">
      <VStack gap={2}>
        <HStack gap={2} vAlign="center" justify="between" wrap="wrap">
          <Text weight="semibold">{g.kind === "lifetime" ? tr("Pro for life") : tr("A year of Pro")}</Text>
          <Badge label={state} variant={g.redeemed || g.refunded ? "neutral" : "success"} />
        </HStack>
        <Text className="tnum gift-code" weight="semibold" size="lg">{formatCode(g.code)}</Text>
        {!g.redeemed && !g.refunded && (
          <HStack gap={2}>
            <Button variant="primary" label={tr("Send gift")} onClick={share} />
            <Button variant="secondary" label={tr("Copy code")} onClick={async () => { await navigator.clipboard?.writeText(formatCode(g.code)).catch(() => {}); showToast({ body: tr("Code copied") }); }} />
          </HStack>
        )}
      </VStack>
    </Card>
  );
}

export function GiftPro() {
  const env = billingEnv();
  const on = giftsOn();
  const appState = useAppState();
  const [refresh, setRefresh] = useState(0);
  const billing = useBillingSession(refresh);
  const token = billing.session?.accessToken ?? null;
  const [currency, setCurrency] = useState<BillingCurrency>("EUR");
  const [kind, setKind] = useState<GiftKind>("year");
  const [founding, setFounding] = useState<FoundingStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [returned, setReturned] = useState<"success" | "cancelled" | null>(null);
  const [gifts, setGifts] = useState<MyGift[] | null>(null);
  const [code, setCode] = useState("");
  const [picked, setPicked] = useState("");
  const [redeemBusy, setRedeemBusy] = useState(false);
  const [redeemError, setRedeemError] = useState<string | null>(null);
  const [redeemed, setRedeemed] = useState<string | null>(null);
  const [showRedeem, setShowRedeem] = useState(false);

  const spaces = billing.session?.upgradableSpaces ?? [];
  const spaceId = spaces.some((s) => s.id === picked) ? picked : (spaces[0]?.id ?? "");
  const spaceName = (id: string) => { const s = spaces.find((x) => x.id === id); return s ? spaceLabelById(appState?.spaces, s) : ""; };

  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get("checkout");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once after hydration (static export has no request)
    if (c === "success" || c === "cancelled") setReturned(c);
    const fromLink = codeFromHash(window.location.hash);
    if (fromLink) { setCode(formatCode(fromLink)); setShowRedeem(true); }
    setCurrency(visitorCurrency(activeLang()));
  }, []);

  useEffect(() => {
    if (!env.enabled) return;
    let live = true;
    getFoundingStatus(env).then((f) => live && setFounding(f)).catch(() => {});
    return () => { live = false; };
  }, [env.enabled, env.supabaseUrl, env.anonKey]); // eslint-disable-line react-hooks/exhaustive-deps -- env is rebuilt each render

  const loadGifts = useCallback(async () => {
    const c = await cloud();
    if (!c) return [];
    const { data, error: e } = await c.rpc("my_gifts");
    if (e) throw e;
    return (data ?? []) as MyGift[];
  }, []);

  useEffect(() => {
    if (!token) return;
    let live = true;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = () => loadGifts().then((g) => {
      if (!live) return;
      setGifts(g);
      // Back from Stripe: the webhook makes the code a moment later. Look again for up to ~30 s.
      if (returned === "success" && g.length === 0 && ++tries < 10) timer = setTimeout(read, 3000);
    }).catch(() => live && setGifts([]));
    read();
    return () => { live = false; clearTimeout(timer); };
  }, [token, returned, loadGifts]);

  const offers = foundingOffers(founding);
  const fp = foundingPrices(currency, undefined, founding?.lifetime_sold ?? 0);
  const chosen: GiftKind = kind === "lifetime" && founding && !offers.lifetime ? "year" : kind;
  const price = chosen === "lifetime" ? fp.lifetime : fp.annual;
  const canBuy = on && env.enabled && !!token && (chosen === "lifetime" ? offers.lifetime : offers.annual);

  async function buy() {
    if (!token) return;
    haptic("soft");
    setBusy(true);
    setError(null);
    try {
      window.location.assign(await createGiftCheckout(env, token, chosen, currency));
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Checkout could not be opened. Please try again."));
      setBusy(false);
    }
  }

  async function redeem() {
    const clean = cleanCode(code);
    setRedeemError(null);
    if (!clean) { setRedeemError(tr("That gift code doesn’t work. Check it and try again.")); return; }
    const c = await cloud();
    if (!c || !spaceId) return;
    haptic("soft");
    setRedeemBusy(true);
    const { data, error: e } = await c.rpc("redeem_gift", { p_code: clean, p_space: spaceId });
    setRedeemBusy(false);
    if (e) { setRedeemError(redeemRefusal(e.message)); return; }
    const r = data as { ok?: boolean; error?: string } | null;
    if (!r?.ok) { setRedeemError(redeemMessage(r)); return; }
    haptic("success");
    setRedeemed(spaceName(spaceId));
    setCode("");
    history.replaceState(null, "", window.location.pathname);
    setRefresh((n) => n + 1);
  }

  const signedOut = env.enabled && billing.ready && !billing.signedIn;

  return (
    <VStack gap={5} className="gift-page">
      <VStack gap={1}>
        <BackLink />
        <Heading level={1} type="display-3">{tr("Give Pro")}</Heading>
        <Text color="secondary" textWrap="pretty">{tr("Gift a year of time together. You pay once; they pick their shared space, and everyone in it gets Pro. Nothing renews, nothing to cancel.")}</Text>
      </VStack>

      {returned === "success" && <Banner status="success" title={tr("Thank you. Your gift code is below, ready to send.")} />}
      {returned === "cancelled" && <Banner status="info" title={tr("Payment cancelled. Nothing was charged.")} />}

      {(showRedeem || redeemed) && (
        <RedeemCard
          code={code} setCode={(v) => { setCode(v); setRedeemError(null); }} spaces={spaces} spaceId={spaceId} setPicked={setPicked}
          label={(s) => spaceLabelById(appState?.spaces, s)} busy={redeemBusy} error={redeemError} redeemed={redeemed}
          signedOut={signedOut} onRedeem={redeem}
        />
      )}

      {gifts && gifts.length > 0 && (
        <VStack gap={2}>
          <Heading level={2}>{tr("Your gifts")}</Heading>
          {gifts.map((g) => <GiftRow key={g.code} g={g} />)}
        </VStack>
      )}

      <VStack gap={3} id="gift-buy">
        <Heading level={2}>{tr("Choose a gift")}</Heading>
        <SelectableCardGroup label={tr("Gift")} isLabelHidden orientation="vertical" value={chosen} onChange={(v) => v && setKind(v as GiftKind)}>
          <SelectableCard value="year" label={tr("A year of Pro")} padding={3}>
            <VStack gap={0.5}>
              <HStack gap={2} vAlign="center" justify="between" wrap="wrap">
                <Text weight="semibold">{tr("A year of Pro")}</Text>
                <Text weight="semibold" className="tnum"><span style={{ whiteSpace: "nowrap" }}>{tr("{price} once", { price: fp.annual })}</span></Text>
              </HStack>
              <Text type="supporting" color="secondary" textWrap="pretty">{tr("365 days of Pro from the day they use the code.")}</Text>
            </VStack>
          </SelectableCard>
          {(!founding || offers.lifetime) && (
            <SelectableCard value="lifetime" label={tr("Pro for life")} padding={3}>
              <VStack gap={0.5}>
                <HStack gap={2} vAlign="center" justify="between" wrap="wrap">
                  <Text weight="semibold">{tr("Pro for life")}</Text>
                  <Text weight="semibold" className="tnum"><span style={{ whiteSpace: "nowrap" }}>{tr("{price} once", { price: fp.lifetime })}</span></Text>
                </HStack>
                <Text type="supporting" color="secondary" textWrap="pretty">{tr("Founding lifetime: Pro with no end date. Uses one of the 300 founding places.")}</Text>
              </VStack>
            </SelectableCard>
          )}
        </SelectableCardGroup>

        {canBuy ? (
          <Button variant="primary" size="lg" width="100%" label={busy ? tr("Opening secure checkout…") : tr("Continue to payment · {price}", { price })} isLoading={busy} onClick={buy} />
        ) : signedOut ? (
          <Button variant="primary" size="lg" width="100%" label={tr("Sign in to give Pro")} href="/app/you" />
        ) : (
          <Button variant="primary" size="lg" width="100%" isDisabled label={tr("Coming later")} />
        )}
        {error && <div role="alert"><Banner status="error" title={error} /></div>}
        <Text type="supporting" color="secondary" textWrap="pretty">{tr("Payment is handled by Stripe. The final price, including any VAT, is shown before you pay. After paying you get a gift code to send.")}</Text>
        <Text type="supporting" color="secondary" textWrap="pretty">{tr("Not used yet? Ask within 14 days and we refund it in full.")}</Text>
      </VStack>

      {!showRedeem && !redeemed && (
        <Button variant="ghost" width="100%" label={tr("I have a gift code")} onClick={() => setShowRedeem(true)} />
      )}
    </VStack>
  );
}

function RedeemCard(p: {
  code: string; setCode: (v: string) => void;
  spaces: { id: string; name: string }[]; spaceId: string; setPicked: (id: string) => void; label: (s: { id: string; name: string }) => string;
  busy: boolean; error: string | null; redeemed: string | null; signedOut: boolean; onRedeem: () => void;
}) {
  if (p.redeemed) return <Banner status="success" title={tr("Pro is on in {space}. Enjoy it together.", { space: p.redeemed })} />;
  return (
    <Card padding={4} className="gift-redeem">
      <form noValidate onSubmit={(e) => { e.preventDefault(); p.onRedeem(); }}>
        <VStack gap={3}>
          <Heading level={2}>{tr("Use a gift code")}</Heading>
          <TextInput
            label={tr("Gift code")}
            value={p.code}
            onChange={p.setCode}
            placeholder="ABCD-EFGH-JKLM"
            autoCapitalize="characters"
            hasAutoCorrect={false}
            hasSpellCheck={false}
            autoComplete="off"
            enterKeyHint="done"
            width="100%"
            size="lg"
          />
          {p.signedOut ? (
            <Button variant="primary" size="lg" width="100%" label={tr("Sign in to use the gift")} href="/app/you" />
          ) : p.spaces.length === 0 ? (
            <Text type="supporting" color="secondary" textWrap="pretty">{tr("A gift goes on a shared space you own or help run. Create one in Spaces, then come back to this link.")}</Text>
          ) : (
            <>
              {p.spaces.length > 1 && (
                <Selector label={tr("Space for the gift")} value={p.spaceId} onChange={(v) => v && p.setPicked(v)}
                  options={p.spaces.map((s) => ({ value: s.id, label: p.label(s) }))} presentation="adaptive" />
              )}
              <Button type="submit" variant="primary" size="lg" width="100%" isLoading={p.busy}
                label={tr("Add Pro to {space}", { space: p.label(p.spaces.find((s) => s.id === p.spaceId) ?? p.spaces[0]) })} />
            </>
          )}
          {p.error && <div role="alert"><Banner status="error" title={p.error} /></div>}
        </VStack>
      </form>
    </Card>
  );
}
