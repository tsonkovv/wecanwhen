import { DROP_IT_IN } from "@/lib/domain/dropFlag";
import type { Currency } from "@/lib/domain/money";
import { msg } from "@/lib/i18n/msg";

/**
 * The money a cost can be in. Złoty comes with Drop it in (WCW-259): an app without it, and a database without
 * 20261230090200_currency_pln.sql, refuse a cost in it.
 */
export const CURRENCY_OPTIONS: { value: Currency; label: string; description: string }[] = [
  { value: "EUR", label: "€ EUR", description: msg("Euro") },
  { value: "CZK", label: "Kč CZK", description: msg("Czech koruna") },
  ...(DROP_IT_IN ? [{ value: "PLN" as const, label: "zł PLN", description: msg("Polish złoty") }] : []),
  { value: "GBP", label: "£ GBP", description: msg("Pound sterling") },
  { value: "USD", label: "$ USD", description: msg("US dollar") },
];
