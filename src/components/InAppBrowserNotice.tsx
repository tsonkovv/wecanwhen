"use client";
import { useState, useSyncExternalStore } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/HStack";
import { VStack } from "@astryxdesign/core/VStack";
import { inAppBrowser, openInBrowserHref, type InApp } from "@/lib/inAppBrowser";

const noop = () => () => {};
// useSyncExternalStore needs the same object back while nothing changed.
let seen: { ua: string; hit: InApp | null } | null = null;
function read(): InApp | null {
  const ua = navigator.userAgent;
  if (!seen || seen.ua !== ua) seen = { ua, hit: inAppBrowser(ua) };
  return seen.hit;
}

/**
 * Shown only inside another app's built-in browser (Instagram, Facebook, Messenger,
 * TikTok and similar). A sign-in made there is not known to Safari or Chrome, and the
 * app cannot be installed from there, so we send people to their own browser first
 * (WCW-097, audit finding 01). Renders nothing in a real browser.
 */
export function InAppBrowserNotice({ reason }: { reason: "signin" | "install" }) {
  const hit = useSyncExternalStore(noop, read, () => null);
  const [copied, setCopied] = useState<"no" | "yes" | "failed">("no");
  if (!hit) return null;

  const browser = hit.os === "ios" ? "Safari" : "your browser";
  const how = hit.os === "ios" ? "Tap ••• and choose Open in browser" : "Open it there";
  const description =
    reason === "signin"
      ? `This is ${hit.app}’s built-in browser. If you sign in here, you’ll need to sign in again in ${browser}. ${how}, or copy the link.`
      : `${hit.app}’s built-in browser can’t add apps to your Home Screen. Open this page in ${browser}, then install from there.`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
  };
  const hasOpen = openInBrowserHref("https://wecanwhen.app/", hit.os) !== null;
  const open = () => {
    const href = openInBrowserHref(window.location.href, hit.os);
    if (href) window.location.href = href;
  };

  return (
    <div role="note" data-in-app-browser={hit.app}>
      <VStack gap={2} hAlign="stretch">
        <Banner
          status="warning"
          title={`Open this in ${browser} first`}
          description={copied === "failed" ? `${description} Copying is blocked here: use the ••• menu or the address bar.` : description}
        />
        <HStack gap={2}>
          {hasOpen && <Button variant="secondary" width="100%" label="Open in browser" onClick={open} />}
          <Button variant={hasOpen ? "ghost" : "secondary"} width="100%" label={copied === "yes" ? "Link copied" : "Copy link"} onClick={copy} />
        </HStack>
      </VStack>
    </div>
  );
}
