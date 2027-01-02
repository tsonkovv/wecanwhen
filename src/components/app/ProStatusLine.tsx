"use client";
/**
 * The Pro status line of one space (WCW-163): who pays and when it renews or
 * ends, for every member; Manage billing for the payer only. Renders nothing
 * without a server line (Free, signed out, or an older server).
 */
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/HStack";
import { Text } from "@astryxdesign/core/Text";
import { billingEnv, createPortal } from "@/lib/billing";
import { useAccount } from "@/lib/cloud/auth";
import { tr } from "@/lib/i18n";
import { useProLine } from "@/lib/proSpaces";
import { proStatusLine } from "@/lib/proStatusLine";

/** @param spaceName prefix the line with the space where several are listed (the Pro page). */
export function ProStatusLine({ spaceId, spaceName }: { spaceId: string; spaceName?: string }) {
  const line = useProLine(spaceId);
  const { session } = useAccount();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const text = proStatusLine(line);
  if (!line || !text) return null;
  const env = billingEnv();
  const manage = line.you_pay && line.kind === "subscription" && env.enabled && !!session?.access_token;
  const open = async () => {
    setBusy(true);
    setErr("");
    try {
      window.location.assign(await createPortal(env, session!.access_token));
    } catch (x) {
      setErr(x instanceof Error ? x.message : tr("Billing could not be opened. Please try again."));
      setBusy(false);
    }
  };
  return (
    <HStack gap={2} vAlign="center" justify="between" wrap="wrap" data-testid="pro-status-line">
      <Text type="supporting" color="secondary" textWrap="pretty">{err || (spaceName ? `${spaceName} · ${text}` : text)}</Text>
      {manage && <Button variant="ghost" size="sm" label={tr("Manage billing")} isDisabled={busy} onClick={open} />}
    </HStack>
  );
}
