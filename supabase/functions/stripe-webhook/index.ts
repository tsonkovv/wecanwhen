// Stripe → WeCanWhen. Authenticated by the Stripe-Signature header (not a Supabase JWT).
import { webhookHandler } from "../_shared/billing.ts";
import { config, store, stripe, verifyStripeEvent } from "../_shared/deps.ts";

Deno.serve(webhookHandler({ config, store, stripe, verify: verifyStripeEvent }));
