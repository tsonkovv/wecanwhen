# Billing runbook (WCW-010): Stripe test mode → live

Stripe hosted Checkout + Billing + Customer Portal, three Supabase Edge Functions, entitlement in Postgres.
No card data touches WeCanWhen. **Live billing, production deploys and spending need founder approval.**

## How it works
| Piece | Where | Does |
|---|---|---|
| `billing-checkout` | `supabase/functions/` | Verifies the user's JWT, asks Postgres *as that user* whether they may upgrade the space (owner/admin, shared, not archived, not already Pro, not already sponsoring another space), maps plan+currency to an allowlisted Stripe lookup key, returns a hosted Checkout URL. |
| `stripe-webhook` | `supabase/functions/` | Verifies `Stripe-Signature`, de-duplicates by event id, **re-reads the subscription from Stripe** and upserts it (so late/out-of-order events converge), revokes + cancels on a full refund. Non-2xx makes Stripe retry. |
| `billing-portal` | `supabase/functions/` | Opens the Stripe Customer Portal for the caller's own customer (card, invoices, cancel at period end). |
| Entitlement | `supabase/migrations/*_billing.sql` | `private.space_is_pro()`: active/trialing, or past_due for 7 days from the first failed renewal; never when refunded/canceled/unpaid/expired. `private.member_cap()` = 25 Pro / 8 Free, enforced by the existing member and invite triggers. |

Pro today = **25 people per space**. Nothing else is paywalled because nothing else is built (WCW-D25).
On expiry nobody is removed and nothing is deleted; only adding people beyond 8 stops. A space with a live subscription cannot be deleted.

## Tests
`npm run test:db` (local Postgres, all migrations, real Stripe signature code, fake Stripe API). CI runs it on every PR plus `deno check` of the functions.

## Turn on test mode (founder/agent, after approval of the migration)
1. Apply the migration to the Supabase project (`supabase db push` or the dashboard; it is additive).
2. Stripe **test** dashboard: `STRIPE_SECRET_KEY=sk_test_… npm run stripe:setup-test -- --webhook-url https://<ref>.supabase.co/functions/v1/stripe-webhook`
   (creates product, 4 prices by lookup key, portal settings, webhook; prints the webhook secret once).
3. Supabase secrets (never in the repo): `supabase secrets set STRIPE_SECRET_KEY=sk_test_… STRIPE_WEBHOOK_SECRET=whsec_… APP_ORIGIN=https://wecanwhen.app`
4. `supabase functions deploy billing-checkout billing-portal stripe-webhook` (webhook uses `verify_jwt = false`, see `supabase/config.toml`).
5. Build the site with `NEXT_PUBLIC_BILLING_ENABLED=true NEXT_PUBLIC_SUPABASE_URL=… NEXT_PUBLIC_SUPABASE_ANON_KEY=…` on a preview first. The purchase form also needs the signed-in session from WCW-018 (`<ProOffer session=…>`).
6. Stripe Billing settings (dashboard): Smart Retries on; after all retries fail → cancel the subscription; send failed-payment and receipt emails.

Test cards: `4242 4242 4242 4242` (succeeds), `4000 0000 0000 0341` (attaches, then renewal fails), `4000 0000 0000 9995` (declined). Use a Stripe test clock to move through renewal, past_due and cancellation.

## Going live (founder only)
Live keys are refused unless `BILLING_LIVE_MODE=true` is set on the functions. Before that: merchant/legal/tax review (VAT, terms, cancellation and refund policy, privacy), Stripe Tax decision, live product setup, real-device checkout.

## Operations
- Refund in the Stripe dashboard: a **full** refund ends Pro immediately and cancels the subscription; partial refunds change nothing.
- Events that could not be applied: `select * from private.stripe_events where processed_at is null or outcome like 'rejected:%';`
- Two live subscriptions on one space (should not happen; checkout blocks it): `select space_id from private.space_subscriptions where status in ('active','trialing','past_due') group by 1 having count(*) > 1;` → refund and cancel the newer one.
