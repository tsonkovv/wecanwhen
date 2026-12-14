import type { ComponentProps } from "react";
import type { DateInput } from "@astryxdesign/core/DateInput";
import type { ISOTimeString } from "@astryxdesign/core/TimeInput";

/** The app stores dates as YYYY-MM-DD and times as HH:MM strings; Astryx inputs brand them. */
export type ISODate = NonNullable<ComponentProps<typeof DateInput>["value"]>;
export const asDate = (s: string) => s as ISODate;
export const asTime = (s: string) => s as ISOTimeString;
