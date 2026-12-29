"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { DoneButton } from "@/components/ui/DoneButton";
import { glyph } from "@/components/ui/glyph";
import { VStack } from "@astryxdesign/core/VStack";
import { inAppBrowser, openInBrowserHref, type InApp } from "@/lib/inAppBrowser";
import { tr, useI18n } from "@/lib/i18n";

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
  useI18n();
  // Said for long enough to read, then it can be copied again.
  useEffect(() => {
    if (copied !== "yes") return;
    const t = window.setTimeout(() => setCopied("no"), 2500);
    return () => window.clearTimeout(t);
  }, [copied]);
  if (!hit) return null;

  const ios = hit.os === "ios";
  const app = { app: hit.app };
  const description =
    reason === "signin"
      ? ios
        ? tr("This is {app}’s built-in browser. If you sign in here, you’ll need to sign in again in Safari. Tap ••• and choose Open in browser, or copy the link.", app)
        : tr("This is {app}’s built-in browser. If you sign in here, you’ll need to sign in again in your browser. Open it there, or copy the link.", app)
      : ios
        ? tr("{app}’s built-in browser can’t add apps to your Home Screen. Open this page in Safari, then install from there.", app)
        : tr("{app}’s built-in browser can’t add apps to your Home Screen. Open this page in your browser, then install from there.", app);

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
          title={ios ? tr("Open this in Safari first") : tr("Open this in your browser first")}
          description={copied === "failed" ? `${description} ${tr("Copying is blocked here: use the ••• menu or the address bar.")}` : description}
        />
        {/* One under the other: side by side "Link copied" doesn't fit a small phone (WCW-255). */}
        <VStack gap={2} hAlign="stretch">
          {hasOpen && <Button variant="secondary" width="100%" label={tr("Open in browser")} onClick={open} />}
          <DoneButton variant={hasOpen ? "ghost" : "secondary"} width="100%" label={tr("Copy link")} doneLabel={tr("Link copied")} icon={<Icon icon={glyph("link")} />} isDone={copied === "yes"} onClick={copy} />
        </VStack>
      </VStack>
    </div>
  );
}
