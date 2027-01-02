"use client";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { makeT, type SiteDict, type SiteLang } from "@/lib/site/t";

/**
 * The website's language for its client parts (buttons, pricing, menu). The
 * page passes its one language file down once; English passes nothing.
 */
const Ctx = createContext<{ lang: SiteLang; dict: SiteDict }>({ lang: "en", dict: {} });

export function SiteLangProvider({ lang, dict, children }: { lang: SiteLang; dict: SiteDict; children: ReactNode }) {
  const v = useMemo(() => ({ lang, dict }), [lang, dict]);
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>;
}

export function useSiteT() {
  const { lang, dict } = useContext(Ctx);
  return useMemo(() => ({ lang, t: makeT(dict) }), [lang, dict]);
}
