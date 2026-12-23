/**
 * One switch for the "Simplify ship-now" batch (WCW-185, WCW-D109; Muse feature-simplify
 * audit 2026-12-20, SHIP items only): one main button on the landing, the budget off
 * Today until a space uses money, golden hours and the what-if folded into the best
 * bet, one weekly card on Today, entry-based space defaults, the countdown on the
 * Free Together result.
 *
 * On unless the build sets NEXT_PUBLIC_SIMPLIFY to "off" (or "0"/"false"). Rollback =
 * set the repository variable NEXT_PUBLIC_SIMPLIFY=off and release again: every part
 * goes back to how it was, no data changes either way. No framework imports.
 * The landing left this switch with its new look (WCW-D135): one main button, always.
 */
export function simplifyOn(flag: string | undefined = process.env.NEXT_PUBLIC_SIMPLIFY): boolean {
  const v = (flag ?? "").trim().toLowerCase();
  return !(v === "off" || v === "0" || v === "false");
}

export const SIMPLIFY = simplifyOn();
