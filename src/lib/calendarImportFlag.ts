/**
 * Rollback switch for calendar import v1 (WCW-198). On unless the build sets
 * NEXT_PUBLIC_CALENDAR_IMPORT to "off" (or "0"/"false"): then every import entry point
 * (Find time, Today, setup) is hidden and plan export (.ics) stays. Already imported
 * times stay as ordinary busy times. No framework imports.
 */
export function calendarImportOn(flag: string | undefined = process.env.NEXT_PUBLIC_CALENDAR_IMPORT): boolean {
  const v = (flag ?? "").trim().toLowerCase();
  return !(v === "off" || v === "0" || v === "false");
}

export const CALENDAR_IMPORT = calendarImportOn();
