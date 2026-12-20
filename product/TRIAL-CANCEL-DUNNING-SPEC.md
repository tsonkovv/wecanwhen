# Trial lifecycle, fair cancel, pause and failed-payment recovery (spec only)

WCW-190 · decision WCW-D112 (accepted by Plamen 2026-12-20 12:17 UTC) · brain T-083 · Muse queue item 6 · 2026-12-20

**Status: SPEC ONLY.** Nothing here changes the trial length, a price, a Stripe setting or payment code. Every build step below waits for Plamen's explicit yes (trial length, pricing and legal are red zone). Stripe, the Pro page and payments are Emilov's area: section 10 lists which parts are his.

## 0. Recommendation first (decision table)

| # | Decision | Options | Recommendation | Why |
|---|---|---|---|---|
| D1 | Trial model | **A** keep 7-day no-card trial, started by a tap (today, WCW-D73) · **B** 14-day no-card trial, started by a tap · **C** reverse trial: Pro switches on by itself for 14 days at the space's first kept plan (a tap can still start it earlier) | **C** | 7 days is shorter than one full cycle of the common rotas (2-2-3 = 14 days, 4-on-4-off = 8 days), so a shift couple never sees Pro across a whole rota. C starts at the aha the rest of the funnel already uses (WCW-D111), needs no extra ask, and still never charges. Section 3 has the full comparison. |
| D2 | Cancel flow for paid monthly/yearly | **a** keep Stripe portal only (today) · **b** our own 3-step in-app flow (reason → one offer → confirm), portal stays for card and invoices · **c** Stripe portal with retention rules | **b** | Same language as the app (EN/CS/PL/UK/BG), our own events, the "terminate here" shape the EU proposal describes, and one offer at most. Portal stays as the fallback. |
| D3 | Pause | none · 1, 2 or 3 months for monthly plans, once per 12 months | **1–3 months, monthly only** | Rota and life changes are seasonal. Kill rule: under 20% of pauses resume → remove pause. |
| D4 | Save offer | none · pause only · pause + "switch to yearly at your next renewal" (existing price) · discount coupon | **pause + switch to yearly, no discount** | A discount is a price change (red zone) and trains people to cancel for a coupon. Switching to the existing yearly price is not a new price. |
| D5 | Grace after a failed renewal | keep 7 days (today) · align to the Stripe retry window (14 days if Stripe stays on its default) | **align to the retry window** | Today Pro switches off on day 7 while Stripe may keep retrying for 2 weeks; a card that succeeds on day 10 brings Pro back with no explanation. |
| D6 | After all retries fail | cancel · mark unpaid · pause | **cancel** (space goes back to Free, data stays) | Simplest; pause-on-failure needs the flexible billing mode (see 7.3). |
| D7 | Winback | in-app only (existing aha triggers) · plus one email 30 days after Pro ended | **in-app only now**; email after a lawyer checks consent | In-app needs nothing new legally. A marketing email to former customers needs a consent check (unknown). |
| D8 | EU withdrawal button (separate from cancel) | lawyer check now · wait | **lawyer check now; build it if confirmed** | Directive (EU) 2023/2673 adds an online "withdraw from contract" function for distance contracts from 19 June 2026 [S1]; the app has none today (withdrawal is by email in /terms). The Czech date is reported as 1 Jan 2027 [S2], unverified. |

Plamen gets one decision card with these rows. A "yes to the recommendation" approves the spec as the plan; each build still goes in its own PR and every red-zone part (D1 trial length, D4, D5, D8) stays behind Plamen's explicit yes on that PR.

## 1. Today, as built (checked in code on 2026-12-20, main@45d91f0)

- **Trial.** Every shared space can get one free Pro trial, no card, app-granted, not Stripe (WCW-D73). Length comes from `private.pro_experiment.trial_days` = 7 (`supabase/migrations/20261215041000_pro_experiment.sql`). An owner or admin starts it with a tap. Entitlement = `private.space_entitled()` (paid or trial).
- **Trial reminders.** In-app sheet "N days of Pro left" from 2 days left (`ENDING_DAYS = 2`, `src/lib/domain/proMoments.ts`), "Your Pro trial ended" sheet for 7 days after the end. Email `trial_ending` to the person who started it, about 3 days before the end (`supabase/migrations/20261216110000_user_emails.sql`, copy in `supabase/functions/_shared/email.ts`). Whether user emails are switched on live: **unverified**.
- **Offers.** Unasked Pro offers only after an aha (WCW-D111, PR 347): kept plan, rota kept going, Sunday minute, Free space full. Welcome/joined/app-open sheets are off.
- **Trial end / downgrade.** Space goes back to Free. Nobody removed, nothing deleted, read/export/delete kept; spaces over the Free cap keep everyone, only new people and invites are refused (`*_free_group_limits.sql`, /terms "Pro").
- **Paid.** Stripe live since 2026-12-16. Monthly and yearly renew until cancelled; founding lifetime is one-time. Cancel = "Manage billing" → Stripe Customer Portal, `subscription_cancel` mode `at_period_end`, no proration (`supabase/functions/billing-setup/index.ts`). Portal has no pause and no retention offer configured.
- **Failed payment.** `past_due` keeps Pro for 7 days from the first failed renewal (`PAST_DUE_GRACE_MS`, `src/lib/domain/entitlements.ts`; `private.subscription_entitles()`). The webhook already reconciles `invoice.payment_failed`, `customer.subscription.paused/resumed` (`supabase/functions/_shared/billing.ts`). `engineering/BILLING.md` says Stripe should run Smart Retries and cancel after the last retry; **what the live Stripe account is set to is unverified**.
- **Refunds and withdrawal.** /terms "Right of withdrawal" (14 days, by email or the EU model form) and "Refunds" (WCW-D107, PR 336). No withdrawal button in the app.
- **Quiet hours.** Push never sends in quiet hours: Free fixed 22:00–08:00, Pro own hours (`supabase/functions/_shared/notify.ts`). Max 5 pushes a day.

## 2. Rules for every screen (no dark patterns)

1. Cancelling is never harder than buying: reachable from the same Pro page, at most 3 screens, the last button always says what it does.
2. One offer at most, once per cancel attempt. "No thanks, cancel" is as big as the offer button and sits right under it.
3. No guilt words, no countdown timers, no fake urgency, no pre-ticked boxes, no "are you sure?" after the confirm.
4. The reason question is optional and skippable with one tap.
5. Every end date shown is the real date from Stripe or the trial row, in the person's language and time zone.
6. Confirmation by email on every cancel, pause and withdrawal, with date and time.
7. Data never leaves with Pro. Every downgrade screen says what stays and what pauses.
8. Payment problems are shown only to the person who pays. Other members see nothing about money.

## 3. Trial options compared

Common to all three: no card, one trial per space ever, ends to Free with data kept, no charge ever without a separate checkout. This already matches the opt-in model in the proposed Digital Fairness Act (Art. 20, trial does not turn into a paid contract by silence) [S3].

| | A. 7 days, tap (today) | B. 14 days, tap | C. Reverse trial, 14 days, starts at first kept plan |
|---|---|---|---|
| Covers one rota cycle | No for 2-2-3 (14 d), yes for 4-on-4-off only if started on day 1 | Yes for 2-2-3 and 4-on-4-off | Yes, and it starts when the couple has already used the app together |
| Who starts it | Owner/admin taps | Owner/admin taps | Automatically on the first "It happened" (plan kept); tap still possible earlier |
| Pros | Built and live; fastest read; matches /terms | Fits rota cycles; higher first-renewal in longer trials for monthly plans (RevenueCat: 72.0% at 10–16 days vs 62.8% at 5–9) [S4] | Trial runs when value is visible; every active couple gets it; no extra ask (fits aha-only, WCW-D111); data kept at the end so it is a reverse trial in the classic sense [S5] |
| Cons | Ends before many rotas repeat; many trials start before anything is planned and expire unused | Longer before money; same "trial expires unused" problem | Spaces that never keep a plan never see Pro unless they tap; needs a small server change (trial start on the kept-plan step); /terms sentence changes (legal) |
| Benchmarks | Monthly trial-to-paid 45.9% at 5–9 days vs 46.6% at 10–16 days (RevenueCat, 17,000+ apps, Aug 2025–Jul 2026) [S4]: length alone barely moves conversion; timing and renewal do | same | Amplitude reports no measured reverse-trial numbers, only the model [S5] |
| Build | none | change `trial_days` 7 → 14 (one row), copy in 5 languages, /terms | B + start trigger + copy; Plamen's project (not Stripe) |
| Red zone | — | trial length + /terms | trial length + /terms |

**Exact copy per option** (EN, then CS; CS uses ty, impersonal where a group is meant).

| Moment | A (7 days, today's wording where it exists) | B (14 days) | C (reverse, 14 days) |
|---|---|---|---|
| Start | EN: Try Pro in {space} free for 7 days. No card. Then it goes back to Free by itself, and nothing is deleted.<br>CS: Vyzkoušej Pro v prostoru {space} 7 dní zdarma. Bez karty. Pak se samo vrátí na verzi zdarma a nic se nesmaže. | EN: Try Pro in {space} free for 14 days, long enough for a full rota. No card. Then it goes back to Free by itself, and nothing is deleted.<br>CS: Vyzkoušej Pro v prostoru {space} 14 dní zdarma, dost dlouho na celý cyklus směn. Bez karty. Pak se samo vrátí na verzi zdarma a nic se nesmaže. | EN: Your first plan happened. Pro is on in {space} for 14 days, free and with no card. There's nothing to cancel: it goes back to Free by itself.<br>CS: První plán vyšel. Pro je v prostoru {space} zapnuté na 14 dní, zdarma a bez karty. Nic se neruší: samo se vrátí na verzi zdarma. |
| Halfway (C and B only, in-app card, no push) | — | EN: Halfway through Pro in {space}. So far: {n} golden hours found, {m} plans kept.<br>CS: Polovina Pro v prostoru {space}. Zatím: {n} zlatých hodin, {m} splněných plánů. | same as B |
| 3 days left (email + in-app) | EN: 3 days of Pro left in {space}. On {date} it goes back to Free. Your plans, people and lists stay.<br>CS: V prostoru {space} zbývají 3 dny Pro. {date} se vrátí na verzi zdarma. Plány, lidé i seznamy zůstanou. | same | same |
| Last day (push, sleep-aware, section 4) | EN: Last day of Pro in {space}. Keep it for everyone, or do nothing and it goes back to Free at {time}.<br>CS: Poslední den Pro v prostoru {space}. Nech si ho pro všechny, nebo nedělej nic a v {time} se vrátí na verzi zdarma. | same | same |
| Ended (in-app, once) | EN: Pro ended in {space}. Everything you made is still here. These pause: {list}.<br>CS: Pro v prostoru {space} skončilo. Všechno, co jste vytvořili, tu zůstává. Pozastaví se: {list}. | same | same |
| /terms sentence (legal, Plamen's yes) | today: "Every shared space can try Pro free for 7 days, without a card" | "… free for 14 days, without a card" | "Pro switches on free for 14 days, without a card, the first time a plan in a shared space is marked as happened; an owner or admin can also start it earlier. Each shared space gets one trial." |

**How to read the result (any option).** Launch scale can't reach significance in a split test (memory: ~2,300 spaces for 2%→4%). Use a before/after cohort read: trial-start weekly cohorts, fixed read at 8 weeks or 300 trials, whichever first. Keep C if trial→paid per *active* space (kept ≥1 plan) is not lower than A and refunds/support mail don't rise. Revert rule from the queue: payers flat and refunds or support up → back to A.

## 4. Sleep-aware reminder timing

Applies to every reminder in this spec (trial, pause-ending, payment).

1. **Target time** = the moment the message is due (e.g. trial end − 3 days).
2. **Awake window** for the recipient, in their time zone: outside their quiet hours (Free 22:00–08:00, Pro their own) **and** outside a sleep block after a painted night shift. Reuse the rested-window logic from Batch B (`src/lib/domain/recovery.ts`: a night shift = busy ≥ 5 h over 02:00–04:00; cut 7 h of sleep after it).
3. Send at the first awake minute at or after the target. If none within 12 h, send at the next 10:00 local.
4. **Last-day message** never later than 6 h before the end and never inside a sleep block; if the only awake slot is after the end, send it the day before.
5. Emails follow the same rule (the email cron runs every 10 minutes, so it can hold a row until the window opens).
6. Max one trial/payment reminder per person per day, on top of the existing 5 pushes/day cap.

Built by Plamen's project (push and email scheduling), no Stripe part.

## 5. Downgrade that keeps data (trial end, cancel, pause, failed payment)

Same rule in all four cases (matches /terms and PRODUCT-CONTRACT): nothing deleted, nobody removed, read/export/delete kept, existing members over the Free cap keep working; new people and invites over the cap are refused; Pro-only tools become read-only or hidden.

**Screen "What changes on Free"** (shown in the ended sheet and on cancel step 1):

- Stays (EN/CS): "Your plans, lists, budgets, photos and everyone in {space}" / "Plány, seznamy, rozpočty, fotky a všichni v prostoru {space}"
- Pauses (EN/CS): built from the Pro registry, e.g. "Golden hours and What if?, more than {cap} people joining, your own quiet hours" / "Zlaté hodiny a Co kdyby?, další lidé nad {cap}, vlastní tichý režim"
- Back with Pro (EN/CS): "Turn Pro back on any time and it all comes back as it was." / "Pro můžeš kdykoli zapnout znovu a vše se vrátí, jak to bylo."

## 6. Cancel flow (paid monthly and yearly; lifetime has no renewal to cancel)

Entry: Pro page and Settings → space → Pro, a plain link **"Cancel Pro here"** / **"Zrušit Pro zde"**, visible without scrolling past an offer. Only the person who pays sees it.

**Step 1: what happens** (bottom sheet)
- Title: "Cancel Pro for {space}" / "Zrušit Pro pro {space}"
- Body: "Pro stays on until {date}. After that you won't be charged again and {space} goes back to Free. Nobody is removed and nothing is deleted." / "Pro zůstane zapnuté do {date}. Potom už ti nic neúčtujeme a {space} se vrátí na verzi zdarma. Nikoho neodebereme a nic nesmažeme."
- "What changes on Free" (section 5), collapsed to one line.
- Optional reason, one tap, skippable: "Want to tell us why? (optional)" / "Chceš nám říct proč? (nepovinné)": Too expensive / Not using it right now / Missing something / Our schedules changed / Other — Je to moc drahé / Teď to nepoužíváme / Něco mi chybí / Změnily se nám směny / Jiný důvod.
- Buttons, same size: "Continue" / "Pokračovat" and "Keep Pro" / "Nechat si Pro".
- Within 14 days of the purchase, an extra line link: "Withdraw from contract here" / "Odstoupit od smlouvy zde" (D8, section 8).

**Step 2: one offer, only if one fits** (skipped otherwise)
- Monthly plan, any reason except "Too expensive": pause. "Need a break instead? Pause Pro for 1, 2 or 3 months. No charges while paused; it restarts on {date} and we'll remind you a week before." / "Potřebuješ spíš pauzu? Pozastav Pro na 1, 2 nebo 3 měsíce. Během pauzy nic neplatíš; znovu se zapne {date} a týden předem ti to připomeneme." Buttons: "Pause for {n} months" / "Pozastavit na {n} měs." and "No thanks, cancel" / "Ne, díky, zrušit".
- Monthly plan, "Too expensive": yearly at the existing price. "Yearly works out at {per_month} a month. Switch at your next renewal instead?" / "Ročně to vychází na {per_month} měsíčně. Přepnout radši při příštím obnovení?" Buttons: "Switch to yearly" / "Přepnout na roční" and "No thanks, cancel" / "Ne, díky, zrušit".
- Yearly plan: no offer (step skipped).

**Step 3: confirm**
- Button: "Confirm cancellation" / "Potvrdit zrušení".
- Done: "Cancelled. Pro stays on in {space} until {date}. We've emailed you a confirmation." / "Zrušeno. Pro zůstane v prostoru {space} zapnuté do {date}. Potvrzení jsme ti poslali e-mailem."
- Until the date: "Changed your mind? Turn renewal back on" / "Chceš to vrátit? Zapnout obnovení" (Stripe `cancel_at_period_end=false`).
- Email: subject "Pro for {space} is cancelled" / "Pro pro {space} je zrušené"; body states received date and time, the end date, that nothing more is charged, and that data stays.

Server: `cancel_at_period_end = true` through a new authenticated Edge Function action for the sponsor only (Emilov). The webhook already reconciles the result.

## 7. Pause and failed payments

### 7.1 Pause (monthly only, D3)
- Lengths 1, 2, 3 months; starts at the end of the paid period; Pro stays until then.
- While paused the space is on Free (the entitlement already treats `paused` as not Pro).
- 7 days before it restarts (sleep-aware email + in-app): "Pro in {space} restarts on {date} at {price}. Want to start now, or cancel instead? Both are one tap." / "Pro v prostoru {space} se znovu zapne {date} za {price}. Chceš začít hned, nebo radši zrušit? Obojí je na jedno klepnutí."
- Stripe facts [S6]: portal pause needs the **flexible billing mode**, `charge_automatically`, status active or past_due, no schedule; once per 12 months in live mode; the portal makes a pause schedule that resumes only after the resumption payment succeeds. Our checkout does not set a billing mode today (no `billing_mode` in `supabase/functions/_shared`), so existing subscriptions are probably classic: **unverified**, Emilov to check. If we keep our own flow (D2 b) we can still call the same pause schedule API.
- Kill rule (queue): under 20% of pauses resume → remove pause.

### 7.2 Failed renewal (dunning)
| Day (from first failure) | Payer sees | Others see | Stripe |
|---|---|---|---|
| 0 | Banner on Pro page and Today: "Your payment for Pro in {space} didn't go through. Update your card by {date} to keep Pro. Nothing else changes." / "Platba za Pro v prostoru {space} neprošla. Aktualizuj kartu do {date}, ať Pro zůstane. Nic jiného se nemění." Button "Update card" / "Aktualizovat kartu" → portal `payment_method_update` deep link | nothing | `invoice.payment_failed`; Stripe failed-payment email if switched on |
| 3, 7 | Same banner; one sleep-aware push on day 3 | nothing | Smart Retries |
| last day − 1 | Email: subject "Pro in {space} ends tomorrow" / "Pro v prostoru {space} zítra skončí"; body "We tried your card a few times and it didn't go through. If you update it today, Pro carries on with no gap. If not, {space} goes back to Free tomorrow and everything stays." / "Kartu jsme zkusili několikrát a platba neprošla. Když ji dnes aktualizuješ, Pro pokračuje bez přerušení. Jinak se {space} zítra vrátí na verzi zdarma a všechno zůstane." | nothing | last retry |
| end | Ended sheet (section 5) | Ended sheet for owner/admin without money words: "Pro ended in {space}." | cancel (D6) |

Hard declines (lost/stolen card, `authentication_required` …) are not retried until a new card is added [S7], so the banner shows at once and the push goes out on day 0.

Stripe settings (live, Plamen/Emilov, not changed by this spec) [S7]: Smart Retries on, default for new accounts is **up to 8 retries within 2 weeks**; "if all retries fail" → cancel; failed-payment customer emails on. App grace (D5) set to the same window.

## 8. EU and national rules (lawyer check: every line is marked)

| Rule | What it asks | Status for us |
|---|---|---|
| Directive (EU) 2023/2673, withdrawal function (new CRD Art. 11a) | Online contracts: a clearly labelled "withdraw from contract" function, a confirmation step ("confirm withdrawal"), acknowledgement on a durable medium; applies from 19 June 2026 [S1] | **Unknown, lawyer.** Covers the 14-day withdrawal, not normal cancellation [S1][S2]. We have no button today. D8. |
| Czech transposition (Civil Code § 1830a, "tlačítkový zákon") | Button e.g. "odstoupit od smlouvy" / "zde odstoupit od smlouvy", then "potvrdit odstoupení od smlouvy"; e-mail confirmation with date and time; fines up to CZK 5 million; reported effective 1 Jan 2027, bill was still in the Senate when written [S2] | **Unknown, lawyer.** Date and final text unverified. |
| Germany § 312k BGB (Kündigungsbutton) | For online ongoing contracts with consumers: button "Verträge hier kündigen", confirmation page, button "jetzt kündigen", immediate confirmation in text form; without it the consumer can cancel any time without notice [S8] | **Unknown, lawyer:** we sell in € across the EU but the app has no German UI. The step 1 → step 3 flow above has the same shape. |
| Proposed Digital Fairness Act (Commission, 11 Nov 2026; not law) | Trials: reminder before end + express consent to pay (our no-card trial already does this). Renewal reminders for long contracts. "Terminate the contract here" + "confirm the contract termination", acknowledgement within a week; bans making cancellation disproportionately harder and repeatedly asking to reconsider [S3] | Proposal only. The cancel flow above is designed to pass it: one offer, no repeat asks. |
| Yearly renewal reminder | Not law today (DFA proposal Art. 21) [S3] | Recommended anyway: one email 14–30 days before a yearly renewal (cheap, cuts refund requests). |
| Winback email to former payers | Consent basis for marketing email | **Unknown, lawyer.** D7 keeps it in-app until checked. |

## 9. Events and metric plan

All counts are aggregate steps in the existing `pro_counts` style (no per-person rows, no payment data), shown in a founder view `private.retention_funnel` (to build).

| Event | When |
|---|---|
| `trial_auto_started` / `trial_tap_started` | C starts at kept plan / a tap starts it |
| `trial_halfway_shown`, `trial_ending_shown`, `trial_lastday_sent`, `trial_ended_shown` | reminders |
| `trial_converted` | a paid subscription or lifetime on a space whose trial ended in the last 30 days |
| `cancel_started`, `cancel_reason_<price/unused/missing/schedule/other/skipped>` | step 1 |
| `cancel_offer_shown_<pause/yearly>`, `cancel_offer_taken_<pause/yearly>` | step 2 |
| `cancel_confirmed`, `cancel_abandoned`, `cancel_undone` | step 3 / left / renewal back on |
| `pause_started_<1/2/3>`, `pause_resumed_auto`, `pause_resumed_early`, `pause_then_cancelled` | pause |
| `payment_failed`, `payment_banner_shown`, `card_update_opened`, `payment_recovered`, `payment_lost` | dunning |
| `withdrawal_started`, `withdrawal_confirmed` | D8 |
| `winback_shown`, `winback_started` | trigger on a former Pro space |

| Metric | Formula | Watch / kill rule |
|---|---|---|
| Trial → paid | `trial_converted` / trials ended, per start-week cohort, split by A vs C | Revert C if payers flat and refunds or support mail up (queue) |
| Trial reach | trials started / spaces with a kept plan | C should be near 100% |
| Save rate | (`cancel_started` − `cancel_confirmed`) / `cancel_started`, offers reported separately | If save rate > 50%, check the flow isn't hiding cancel |
| Pause resume | `pause_resumed_auto + early` / pauses ended | < 20% → remove pause (queue) |
| Involuntary churn | `payment_lost` / active subscriptions per month | Target: recovery (`payment_recovered` / `payment_failed`) above 50% |
| Guardrails | refund requests, support mails mentioning cancel, complaints | Any rise after a launch → stop and review |

## 10. Who builds what (after Plamen's yes)

| Part | Owner | Stripe setting needed |
|---|---|---|
| Trial length / reverse start / reminders / sleep-aware timing / "What changes on Free" / copy in 5 languages | Plamen's project (app) | none (trial is app-granted) |
| /terms trial sentence, withdrawal button text | Plamen's yes (legal) | none |
| Cancel flow Edge Function + screens, undo, confirmation email | Emilov (payments, Pro page) | none for cancel_at_period_end |
| Pause | Emilov | flexible billing mode on subscriptions; portal `subscription_pause` if the portal is used |
| Dunning banner + emails, grace change (D5) in `private.subscription_entitles()` and `PAST_DUE_GRACE_MS` | Emilov (entitlement) | Smart Retries window, after-retries = cancel, failed-payment emails (live dashboard) |
| Events + `private.retention_funnel` | Plamen's project, Emilov's events wired in his PRs | none |

## Sources

- [S1] Taylor Wessing, "Withdrawal button as compliance risk for EU and non-EU businesses" (Feb 2026): https://www.taylorwessing.com/en/insights-and-events/insights/2026/02/withdrawal-button-as-compliance-risk-for-eu-and-non-eu-businesses
- [S2] epravo.cz, "Tlačítkový zákon 2026: novinky pro e-shopy a online podnikatele": https://www.epravo.cz/top/clanky/tlacitkovy-zakon-2026-novinky-pro-eshopy-a-online-podnikatele-121632.html
- [S3] Freshfields, "EU Consumer Package #1: Subscriptions under the proposed Digital Fairness Act": https://www.freshfields.com/en/our-thinking/blogs/technology-quotient/eu-consumer-package-1-subscriptions-under-the-proposed-digital-fairness-act-102oepl
- [S4] RevenueCat, "Free trial length" (17,000+ apps, Aug 2025–Jul 2026, published 28 Sep 2026): https://www.revenuecat.com/blog/growth/free-trial-length
- [S5] Amplitude, "Reverse trial": https://amplitude.com/en-us/blog/reverse-trial
- [S6] Stripe docs, "Let customers pause subscriptions in the customer portal": https://docs.stripe.com/customer-management/pause-subscriptions ; retention rules: https://docs.stripe.com/billing/retention/rules
- [S7] Stripe docs, "Automate payment retries": https://docs.stripe.com/billing/revenue-recovery/smart-retries
- [S8] § 312k BGB: https://www.gesetze-im-internet.de/bgb/__312k.html

None of these is legal advice; every legal line above is marked for a lawyer's check.
