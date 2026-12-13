// POST → {url} of the Stripe Customer Portal for the caller's own billing account.
import { portalHandler } from "../_shared/billing.ts";
import { config, store, stripe, userScope } from "../_shared/deps.ts";

Deno.serve(portalHandler({ config, store, stripe, userScope }));
