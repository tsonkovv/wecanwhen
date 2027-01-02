"use client";
import { sitePrice, type SiteLang } from "@/lib/site/t";
import { useSiteCurrency } from "./useLifetimeOffer";

/** A price in the story's drawn bill, in the same currency the pricing shows (one currency per visitor, WCW-D97/WCW-190). */
export function StoryPrice({ lang, czk, other }: { lang: SiteLang; czk: number; other: number }) {
  const cur = useSiteCurrency(lang);
  return <>{sitePrice(lang, cur, cur === "CZK" ? czk : other)}</>;
}
