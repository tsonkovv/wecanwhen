// POST {kind: "year"|"lifetime", currency: "EUR"|"CZK"|"USD"} → {url} of Stripe hosted Checkout for a Pro gift (WCW-165).
// Off (404) unless WCW_GIFTS=on, which only the founder sets after approving gift prices and terms.
import { giftCheckoutHandler } from "../_shared/billing.ts";
import { config, store, stripe, userScope } from "../_shared/deps.ts";

Deno.serve(giftCheckoutHandler({ config, store, stripe, userScope }));
