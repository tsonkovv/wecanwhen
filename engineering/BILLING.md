# Billing runbook (WCW-010): Stripe test mode → live

Stripe hosted Checkout + Billing + Customer Portal, three Supabase Edge Functions, entitlement in Postgres.
No card data touches WeCanWhen. **Live billing, production deploys and spending need founder approval.**

## How it works
| Piece | Where | Does |
|---|---|---|
| `billing-checkout` | `supabase/functions/` | Verifies the user's JWT, asks Postgres *as that user* whether they may upgrade the space (owner/admin, shared, not archived, not already Pro; one person can pay for several spaces, each with its own subscription, WCW-200), maps plan+currency to an allowlisted Stripe lookup key, returns a hosted Checkout URL. |
| `stripe-webhook` | `supabase/functions/` | Verifies `Stripe-Signature`, de-duplicates by event id, **re-reads the subscription from Stripe** and upserts it (so late/out-of-order events converge). On a full refund it asks Stripe which invoice the refunded payment paid, and revokes + cancels only that invoice's subscription (WCW-265). Non-2xx makes Stripe retry. |
| `billing-portal` | `supabase/functions/` | Opens the Stripe Customer Portal for the caller's own customer (card, invoices, cancel at period end). Body `{"flow":"payment_method_update"}` opens it straight on the card form (Update card, WCW-D117). |
| Entitlement | `supabase/migrations/*_billing.sql` | `private.space_is_pro()`: active/trialing, or past_due for 14 days from the first failed renewal (WCW-D117: Stripe's default retry window; was 7); never when refunded/canceled/unpaid/expired. `private.member_cap()` = 8 people in a Pro space; on Free 4 in one shared space and 2 in the other (WCW-D71, WCW-D72), enforced by the existing member and invite triggers. |

Pro = **8 people per space** (WCW-D72), the Pro space doesn't count toward the 2 Free spaces, and the features the Pro page lists. The app decides what is Pro in one place, `src/lib/domain/entitlements.ts`; the same numbers are in `PLAN_LIMITS` there.
On expiry nobody is removed and nothing is deleted; only adding people beyond the Free size stops. A space with a live subscription cannot be deleted.

**When a Pro ends (WCW-272):** if `cancel_at_period_end` is true, **or** `cancel_at` falls inside the paid period. New subscriptions are in Stripe's flexible billing mode, and a cancel in the portal sets only the second there. The app then says "Pro until {date}" instead of "renews {date}".

**Two subscriptions of one payer (WCW-272):** each carries a description with a number, "WeCanWhen Pro, space 2", so that they can be told apart in Stripe's portal. The space's name or kind never goes to Stripe.

**One space is paid for once (WCW-272):** a new checkout closes the payer's other open ones for that space, and a checkout is refused (409) when Stripe already runs this payer's plan for it. Two different payers can still pay at the same moment: the webhook then logs `space … is paid for twice`, and a person refunds one.

## Client (`/app/pro`)
`src/lib/cloud/billingSession.ts` reads the signed-in person's memberships and `space_billing_status` for each shared space (only what RLS already shows them), offers the spaces they own or admin that are not archived and not Pro yet, and shows *Manage billing* to sponsors. After Stripe returns to `/app/pro?checkout=success&space=…` the page re-reads status every 5 s for up to a minute and shows "Pro is on in …" once the webhook has applied the subscription. Signed out, the button links to sign-in on the Settings screen (`/app/you`).

### In-page payment form (WCW-130, off by default)
With `NEXT_PUBLIC_STRIPE_ELEMENTS=true` and `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_live_…` (GitHub → Settings → Secrets and variables → Actions → Variables; a publishable key is public by design) the Continue button opens Stripe's Contact details and Payment Elements on the Pro page instead of redirecting to checkout.stripe.com. `billing-checkout` gets `ui: "elements"` and creates the same Checkout Session with `ui_mode: "elements"` and a `return_url` of `/app/pro?checkout=success&space=…&session_id={CHECKOUT_SESSION_ID}`, so the webhook, prices, founding counts and the success banner are unchanged. Card data stays in Stripe's iframes. The CSP in `public/.htaccess` allows Stripe.js and Link (Stripe's list in docs.stripe.com/security/guide). Turn off by unsetting the variable and releasing again; hosted Checkout comes back. The server change must be deployed (`billing-checkout`) before the variable is set, or the form shows "Checkout could not be opened".

## Tests
Browser: build with `NEXT_PUBLIC_SUPABASE_URL=https://e2e-test.supabase.co NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_e2e NEXT_PUBLIC_BILLING_ENABLED=true npm run build:release`, serve `out/`, then `BASE_URL=… node e2e/billing.cjs` (Supabase and Stripe intercepted). Server: `npm run test:db` (local Postgres, all migrations, real Stripe signature code, fake Stripe API). CI runs it on every PR plus `deno check` of the functions.

## Turn on test mode (founder/agent, after approval of the migration)
1. Apply the migration to the Supabase project (`supabase db push` or the dashboard; it is additive).
2. Stripe **test** dashboard: `STRIPE_SECRET_KEY=sk_test_… npm run stripe:setup-test -- --webhook-url https://<ref>.supabase.co/functions/v1/stripe-webhook`
   (creates product, 4 prices by lookup key, portal settings, webhook; prints the webhook secret once).
3. Supabase secrets (never in the repo): `supabase secrets set STRIPE_SECRET_KEY=sk_test_… STRIPE_WEBHOOK_SECRET=whsec_… APP_ORIGIN=https://wecanwhen.app`
4. `supabase functions deploy billing-checkout billing-portal stripe-webhook` (webhook uses `verify_jwt = false`, see `supabase/config.toml`).
5. GitHub → Settings → Secrets and variables → Actions → **Variables**: set `NEXT_PUBLIC_BILLING_ENABLED` = `true` (needs `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, the same values sign-in uses). The next Release build then shows the purchase form on `/app/pro` to signed-in owners/admins of a shared space. Empty = "Coming soon", exactly as before.
6. Stripe Billing settings (dashboard): Smart Retries on; after all retries fail → cancel the subscription; send failed-payment and receipt emails.

Test cards: `4242 4242 4242 4242` (succeeds), `4000 0000 0000 0341` (attaches, then renewal fails), `4000 0000 0000 9995` (declined). Use a Stripe test clock to move through renewal, past_due and cancellation.

## Going live (founder only)
Live keys are refused unless `BILLING_LIVE_MODE=true` is set on the functions. Before that: merchant/legal/tax review (VAT, terms, cancellation and refund policy, privacy), Stripe Tax decision, live product setup, real-device checkout.

### One-time setup link (WCW-124, no terminal)
`billing-setup` (Edge Function, `verify_jwt = false`) creates the WCW-D86 prices (monthly and yearly list `_v2`, founding yearly = the old `wcw_pro_annual_*` keys, in EUR, CZK and, since WCW-D89, USD; lifetime only with `WCW_LIFETIME_APPROVED=true`: early-bird `wcw_pro_lifetime_early_*` for the first 100 places and `wcw_pro_lifetime_*` after, checkout picks the step from the server count), the Customer Portal settings and the webhook in whichever Stripe account `STRIPE_SECRET_KEY` belongs to (live or test), and shows the webhook signing secret once. Idempotent; never deletes. Gate: `WCW_SETUP_TOKEN` secret (32+ characters, typed by the founder in Supabase, never in chat or GitHub); without it the function answers 404.
1. Supabase → Edge Functions → Secrets: `STRIPE_SECRET_KEY` (sk_live_…), `APP_ORIGIN` = https://wecanwhen.app, `WCW_SETUP_TOKEN` = any long random text.
2. Open `https://<project-ref>.supabase.co/functions/v1/billing-setup?token=<that text>` once. Copy the `whsec_…` it shows into the secret `STRIPE_WEBHOOK_SECRET`.
3. Delete `WCW_SETUP_TOKEN` (the link then answers 404).

A standard secret key (`sk_live_…`, Developers → API keys → Standard keys) is simplest. A restricted key (`rk_live_…`) also works and is treated as live everywhere, but needs Write on: Products, Prices, Customer portal, Webhook endpoints (setup), Customers, Checkout Sessions, Subscriptions (checkout, portal, refunds), and Read on: Invoices (refunds, WCW-265: without it a refund ends nothing, the event fails and Stripe gives up after three days), PaymentIntents and Charges (lifetime passes and gifts, WCW-272: without them such a purchase fails in the webhook and nobody gets Pro; refunds, WCW-273: without them a refund fails). The setup page is plain text because Supabase serves function responses to browsers as text/plain.
4. When both founders approve live money: `BILLING_LIVE_MODE=true`, `WCW_PRICE_LADDER=on` (the client's `LADDER_ON` must match, or the page shows other prices than Stripe charges), then `NEXT_PUBLIC_BILLING_ENABLED=true` and the Release workflow.

## Gift Pro (WCW-165, WCW-D100)
- `billing-gift` (verify_jwt): POST `{kind: "year"|"lifetime", currency}` from a signed-in buyer → hosted Checkout in payment mode, metadata `wcw_gift`, `wcw_buyer_id`. 404 unless `WCW_GIFTS=on`.
- Webhook: a paid payment-mode session with `wcw_gift` in Stripe's copy → `billing_apply_gift` (checks the customer is the buyer's, makes the code). `charge.refunded` (full) → `billing_revoke_gift_for_refund`. `charge.dispute.created` (a chargeback) → the same revoke for a gift or a lifetime pass (WCW-D117), but not when the bank only asks a question first (an inquiry, status `warning_…`, outcome `ignored:inquiry`); if that becomes a chargeback, `charge.dispute.funds_withdrawn` ends it (WCW-272); a disputed subscription renewal is left alone.
- Prices: gift year `wcw_gift_year_{eur,czk,usd}` (one-time, created by billing-setup only with `WCW_GIFTS_APPROVED=true`); lifetime gift reuses `wcw_pro_lifetime_*`.
- App: `/app/gift` (buy, your gifts, redeem; `NEXT_PUBLIC_GIFTS=true`), RPCs `my_gifts`, `redeem_gift`. Status line kind `gift`.
- Turn on (founder): apply `20261219162218_gift_pro`, deploy `billing-gift` + `stripe-webhook` + `billing-setup`, set `WCW_GIFTS_APPROVED=true` and open the setup link once, set `WCW_GIFTS=on`, release with `NEXT_PUBLIC_GIFTS=true`. Test first with a Stripe sandbox key on a preview, never the live site.
- Refund a gift: full refund in Stripe. Unused: the code stops working. Used: Pro from it ends now.

## Operations
- Refund in the Stripe dashboard: a **full** refund ends Pro immediately and cancels the subscription, only for the space that payment paid for; the customer's other spaces keep Pro. Partial refunds change nothing.
- A full refund with outcome `ignored:period_still_paid` changed nothing, because another payment of the same subscription that isn't refunded covers that day (a charge taken twice, or an older month given back; WCW-D170). If the person wanted to stop, refund that payment too, which ends Pro. Between a renewal date and the renewal's payment nothing covers the day yet, so a refund then ends Pro.
- A full refund with outcome `rejected:refund_unmatched` changed nothing: the payment paid no subscription we know, or more than one. Look the payment up in Stripe. If it was for Pro, cancel that subscription there (**Cancel immediately**); the webhook then ends Pro for its space.
- Did a refund end the wrong Pro before WCW-265 was live? Look at once, when it goes live, and compare each row with the payment in Stripe (`revoke_reason` names the charge): `select * from private.space_subscriptions where revoke_reason like 'refund:%' and stripe_customer_id in (select stripe_customer_id from private.space_subscriptions group by 1 having count(*) > 1);`
- `ignored:refunded`: a lifetime pass or gift was refunded in full before its purchase reached us, so it was never stored. Nothing to do.
- Somebody cancelled in the portal before WCW-272 was live and still reads "renews": edit any metadata of that subscription in Stripe, the event it sends puts it right.
- Events that could not be applied: `select * from private.stripe_events where processed_at is null or outcome like 'rejected:%' or outcome = 'ignored:period_still_paid';`
- Two live subscriptions on one space (two payment pages were open at once): `select space_id from private.space_subscriptions where status in ('active','trialing','past_due') group by 1 having count(*) > 1;` → refund and cancel the newer one.
- **Who looks, and when:** the last two checks run in the Friday audit (brain, `00-Orchestrator/Cadence.md`) and after every deploy of `stripe-webhook`. What they find goes to Emilov (payments). A `rejected:` event can mean that somebody paid and has no Pro: that one is looked at the same day.

### Somebody withdraws within 14 days
`/terms#withdrawal` lets us keep a part for the days they already had Pro. So the refund is partial, **and a partial refund changes nothing by itself**: without step 2 they keep Pro and are charged again.
1. Work out the part we keep, by the days they had Pro out of the days they paid for. Refund the rest on that payment in Stripe, within 14 days of their message.
2. Cancel that subscription in Stripe with **Cancel immediately**, without prorating. "At the end of the period" leaves Pro on.
3. Check that the space is no longer Pro: `select private.space_is_pro('<space id>');`

If we keep nothing, refund in full: then steps 2 and 3 happen by themselves. A founding lifetime is refunded in full when the Pro features weren't used yet (`/terms#lifetime`), a gift always in full (`/terms#gift`); both end by themselves.

### A charge was taken twice
`/terms#refunds`: always refunded in full.
- **Two subscriptions for one space:** refund the newer one in full. It ends by itself, and the other one keeps Pro on. Check with the query in step 3 above.
- **Two payments for one subscription:** refund one of them in full. Pro and the subscription stay, because the other one covers the time (WCW-273; until that is deployed a full refund of either ends Pro).

### Before refunding somebody who pays for two spaces
Until `stripe-webhook` with WCW-265 is deployed, a full refund ends Pro in their **newest** space, whichever one was refunded. Look first whether they have two: `select space_id, status, stripe_subscription_id from private.space_subscriptions where stripe_customer_id = '<cus_…>' and status in ('active','trialing','past_due');` More than one row: wait for the deploy.
