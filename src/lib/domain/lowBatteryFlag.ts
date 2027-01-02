import { DROP_IT_IN } from "./dropFlag";
/**
 * Low-battery day (Wave 1, slice 2, WCW-260), “Take it easy today” on the screen. On in every release since 0.9.0
 * (.github/workflows/release.yml), as Drop it in is. Hidden unless the build is made with NEXT_PUBLIC_LOW_BATTERY=beta; it asks the
 * others the way Drop it in does, so without that it stays hidden too. Rollback: build without it. Pure.
 */
export const lowBatteryOn = (flag: string | undefined = process.env.NEXT_PUBLIC_LOW_BATTERY, canAsk = DROP_IT_IN): boolean => canAsk && (flag ?? "").trim().toLowerCase() === "beta";
export const LOW_BATTERY = lowBatteryOn();
