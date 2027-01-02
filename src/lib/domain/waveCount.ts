/**
 * Wave 1 counting (WCW-259): seven more steps of the daily counter (drop_created, drop_confirmed, partner_answered,
 * low_battery_proposed, low_battery_accepted, score_tick, week_picture_shared). A step name and a day, as for the rest
 * (WCW-D49): never what somebody typed, a name, a time or an id.
 *
 * WAVE1_COUNT_ON is the founder's switch: the privacy page says what is counted, and its sentence follows this switch.
 * On since Plamen's yes of 2026-12-30 ("Yes, with counting"). The sentence names only what people can do already: the
 * lighter day and Today's ticks are in it since 0.9.0, the week's picture joins it with its own slice.
 * No framework imports.
 */
export const WAVE1_COUNT_ON: boolean = true;
export const WAVE1_STEPS = ["drop_created", "drop_confirmed", "partner_answered", "low_battery_proposed", "low_battery_accepted", "score_tick", "week_picture_shared"] as const;
export type Wave1Step = (typeof WAVE1_STEPS)[number];
