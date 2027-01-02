/**
 * One source for every number a person reads about plans (Plamen 2026-12-19,
 * funnel brief rule 2): Free limits, Pro room, founding caps and end date,
 * prices and the currency rule. The landing, the app and the Pro screens read
 * these; copy never writes a number itself (guarded by offer.test.ts).
 * The limits come from entitlements (WCW-D71), prices and caps from the price
 * ladder (WCW-D86/D89/D97). No framework imports.
 */
import { PLAN_LIMITS } from "./entitlements";
import {
  FOUNDING_ANNUAL_CAP,
  FOUNDING_ENDS,
  FOUNDING_LIFETIME_CAP,
  FOUNDING_LIFETIME_EARLY_CAP,
  LADDER_PRICES,
  LIFETIME_EARLY_PRICES,
  primaryCurrency,
} from "./priceLadder";

export const OFFER = {
  free: {
    /** Shared spaces a Free account owns. */
    spaces: PLAN_LIMITS.free.ownedSharedSpaces,
    /** People across both: one space of up to 4 and one of up to 2 (WCW-D71). */
    people: PLAN_LIMITS.free.membersPerSharedSpace + PLAN_LIMITS.free.smallSpaceMembers,
    bigSpace: PLAN_LIMITS.free.membersPerSharedSpace,
    smallSpace: PLAN_LIMITS.free.smallSpaceMembers,
  },
  pro: { people: PLAN_LIMITS.pro.membersPerSharedSpace },
  founding: {
    /** Founding YEARLY price: the first N groups (WCW-D86). */
    annualCap: FOUNDING_ANNUAL_CAP,
    /** Founding LIFETIME: N places in all, the first `lifetimeEarlyCap` at the early-bird price (WCW-D89). */
    lifetimeCap: FOUNDING_LIFETIME_CAP,
    lifetimeEarlyCap: FOUNDING_LIFETIME_EARLY_CAP,
    ends: FOUNDING_ENDS,
  },
  prices: LADDER_PRICES,
  lifetimeEarlyPrices: LIFETIME_EARLY_PRICES,
  currency: primaryCurrency,
} as const;
