// POST {space_id, plan: "monthly"|"annual", currency: "EUR"|"CZK"} → {url} of Stripe hosted Checkout.
import { checkoutHandler } from "../_shared/billing.ts";
import { config, store, stripe, userScope } from "../_shared/deps.ts";

Deno.serve(checkoutHandler({ config, store, stripe, userScope }));
