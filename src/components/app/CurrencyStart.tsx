"use client";
import { useEffect } from "react";
import { startsInKoruna } from "@/lib/domain/costs";
import { activeLang, useLangReady } from "@/lib/i18n";
import { startCurrency } from "@/lib/startCurrency";
import { actions, currencyChosen, useAppState } from "@/lib/store";

/** Someone in Czechia or Poland who never picked a currency writes in Kč or zł, not in the old euro default (WCW-216, WCW-259). */
export function CurrencyStart() {
  const s = useAppState();
  const ready = useLangReady();
  const due = ready && !!s?.profile.onboarded && startsInKoruna(s, "CZK");
  useEffect(() => {
    if (!due || currencyChosen()) return;
    const start = startCurrency(activeLang());
    if (start === "CZK" || start === "PLN") actions.setCurrency(start);
  }, [due]);
  return null;
}
