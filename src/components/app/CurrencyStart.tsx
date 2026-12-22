"use client";
import { useEffect } from "react";
import { startsInKoruna } from "@/lib/domain/costs";
import { activeLang, useLangReady } from "@/lib/i18n";
import { visitorCurrency } from "@/lib/billing";
import { actions, currencyChosen, useAppState } from "@/lib/store";

/** Someone in Czechia who never picked a currency writes in Kč, not in the old euro default (WCW-216). */
export function CurrencyStart() {
  const s = useAppState();
  const ready = useLangReady();
  const due = ready && !!s?.profile.onboarded && startsInKoruna(s, "CZK");
  useEffect(() => {
    if (due && !currencyChosen() && visitorCurrency(activeLang()) === "CZK") actions.setCurrency("CZK");
  }, [due]);
  return null;
}
