# Metered limits and more than one Pro space (spec only)

WCW-200 · decision WCW-D120 (accepted by Plamen 2026-12-20 18:58 UTC: M1 A, M2 b, M3 ii) · brain T-087 · Muse queue item 10 · 2026-12-20

**Status: SPEC ONLY.** Nothing here changes a limit, a price, a plan, Stripe or app code. Plan caps, prices, bundles and the one-Pro-space rule are red zone: every build step below waits for Plamen's explicit yes. Stripe, checkout, the Pro page purchase flow and the You screen are Emilov's area (section 8).

Muse's brief: "Free meters after habit (1 space, people/items/polls/horizon limits as BUSINESS_MODEL), Pro multiple spaces couple+family+friends, limit-hit paywall exact benefit. Bundle/expansion price is Plamen decision." The `BUSINESS_MODEL` document it names is **not in the app repo or the brain** (searched 2026-12-20): this spec works from `docs/founder-kit/PRODUCT-CONTRACT.md`, the decision log and the code.

## 0. Recommendation first (decision table)

| # | Decision | Options | Recommendation | Why |
|---|---|---|---|---|
| M1 | Free meters | **A** keep Free as decided (WCW-D71: 2 shared spaces you run, one up to 4 people and one up to 2; no item, poll or horizon meters) and first count how often the two existing caps are hit · **B** Muse's version: Free = 1 shared space, plus meters on items, open polls and how far ahead you can plan · **C** keep 2 spaces, add one soft meter: at most 3 open polls at a time per Free space | **A** | We have no limit-hit data yet: neither cap is counted today (section 1). B cuts the core loop the contract promises free (tasks, lists, shopping, polls, "basic participation is never paywalled") and would need a contract, /terms, pricing page and landing change plus grandfathering. At launch scale the risk to partner-answer rate is larger than the revenue it could add. Revisit with data: section 6. |
| M2 | Pro on more than one space (expansion) | **a** keep the launch rule: one paid Pro space per person (today) · **b** lift the rule: buy Pro for each space at the same price, no new price · **c** second and later spaces at half price (€3.49/mo or €29.99/yr; 69 Kč / 599 Kč; $3.49 / $29.99) · **d** "All my spaces" plan: up to 3 spaces €9.99/mo or €89.99/yr (199 Kč / 1,790 Kč; $9.99 / $89.99) | **b** | Today a person who runs a couple space and a family space **cannot** buy Pro for both: the server refuses with "You already pay for Pro in another space" (section 1). That blocks the exact couple+family+friends case Muse names. b uses existing Stripe prices, adds no plan and no discount, so nothing to explain on the pricing page beyond "per space". c and d are new prices (Stripe objects, terms, pricing page) and d is a third plan, which the contract rules out at launch. Re-read after 20 people pay for 2+ spaces. |
| M3 | Offer at the 3rd shared space | **i** keep today's message ("Delete one or join others' spaces instead") · **ii** add the Pro way out: "Put Pro on one of your spaces and it stops counting" as a `space_cap` trigger in the existing aha-only registry | **ii** | Pro already removes a space from the 2-space count (WCW-D72), but the moment a person hits that cap the app never says so. Same rules as the other triggers (1 per visit, cool-down, 2× "Not now" pauses it). Not a price or limit change, but it is a new paywall moment, so it goes with M1. |
| M4 | If a new limit is ever added | grandfather by date · grandfather per person forever · no grandfathering | **by date**: a new limit applies only to spaces created after the switch-on date; spaces already over it keep everything | Matches how D71 was rolled out (nobody removed, only new people and invites refused) and the contract's "on expiry preserve all data". |

One decision card for Plamen with M1–M3; M4 only matters if he picks M1 B or C. A yes to the recommendation means: M1 A, M2 b, M3 ii. Each build is its own PR; M2 b is Emilov's server/checkout area (section 8).

## 1. Today, as built (checked in code on 2026-12-20, main@001f467)

**One config source.** Plan caps live in `PLAN_LIMITS` (`src/lib/domain/entitlements.ts`) and are mirrored on the server by `private.free_cap_large()` = 4, `private.free_cap_small()` = 2, `private.pro_cap()` = 8 (`supabase/migrations/20261215042000_free_group_limits.sql`). Prices, founding caps and currency live in `src/lib/domain/priceLadder.ts`. No other limit constants for plans exist. There is no test that the TypeScript and SQL numbers match (proposal in section 5).

| Limit | Free | Pro (per space) | Where enforced | Counted? |
|---|---|---|---|---|
| Shared spaces you run | 2 (Pro spaces don't count) | n/a | `canCreateSharedSpace` (client), `private.active_owned_count` (server) | **No.** Hitting it shows "Free includes 2 shared spaces you own. Delete one or join others’ spaces instead." with no Pro path. |
| People per shared space | 4, or 2 when you already run another Free space with more than 2 (6 total) | 8 | `memberCap` / `private.member_cap()`; members + pending invites | Partly: the "space full" Pro trigger (`limit`, WCW-189) counts `moment_limit_shown/_dismissed/_started`, but only when the sheet shows (1 per visit, cool-down), not every hit. |
| Spaces you join | any | any | not limited | n/a |
| Personal space | always free, not shareable | n/a | | |
| Pro spaces one person can pay for | n/a | **1** (monthly, yearly or lifetime) | `public.billing_checkout_eligibility` → "You already pay for Pro in another space" (`20261219162218_gift_pro.sql`) | No |
| Items (to-dos, shopping, notes, costs) | not limited | not limited | | |
| Open polls, poll options | polls not limited; 12 options per poll for everyone (`MAX_POLL_OPTIONS`) | same | | |
| How far ahead Find time looks | not limited (week by week) | same | | |
| Calendar import | 5 MB / 3,000 blocks per import for everyone (safety, not commercial) | same | `calendarImport.ts` | |
| Day photo | 1 per space per day, purged | same | | |

**Pro features (not meters).** Day timeline / golden hour, to-dos with time/place/notes/private, live monthly budget, Arrange Today, more alert kinds, what-if swap simulator. These are features, not counts, and stay as they are.

**Never limited (guardrail from the queue and the contract).** Free Together link and answer (`/t`), overlap reveal, the first plan, inviting the partner (the second seat), guest votes, joining someone's space, the personal space, read/export/delete of your data.

**Docs drift found.** `PRODUCT-CONTRACT.md` still lists the old prices (€4.99/month, €39.99/year, 99/799 Kč) and "trial only on annual, 7 days". The approved prices are WCW-D86/D89 in `priceLadder.ts`; the trial is WCW-D73 (7 days, every shared space, no card) with WCW-D112 approving a 14-day reverse trial not built yet. Updating the contract text is a red-zone doc change: flagged for Plamen, not changed here.

## 2. Meter catalogue (what could be metered, and the verdict)

Rule from the queue: meter only after the habit forms, never on the loop that brings the partner in.

| Candidate | Habit first? | Hurts the loop? | Verdict |
|---|---|---|---|
| Shared spaces you run (2) | yes: you need one working space before a second | no | **Keep 2.** Going to 1 (M1 B) blocks the common "couple + family" pair on day one. |
| People per space (4/2 → 8) | yes | no: the second seat (partner) is always free | **Keep.** Already the main Free → Pro moment. |
| Pro spaces per payer (1) | n/a | blocks expansion revenue | **Lift** (M2 b). |
| Open polls per space | weak | yes: polls are how friend groups arrive (guest vote, WCW-153) | **Don't meter** (M1 C only if Plamen wants a test). |
| Items (to-dos, shopping, notes) | yes | indirectly: lists are the daily reason to open | **Don't meter.** The contract promises them on Free. |
| Planning horizon | no | yes: Find time is the aha | **Don't meter.** |
| History / older days | n/a | no | **Don't meter.** Data is never locked. |
| Photo storage | n/a | no | Keep as is (daily purge). "Expanded albums" stays a future Pro feature, not a meter. |

## 3. Limit-hit moments (exact copy, EN + CS)

Only for M3 ii and the existing people cap. All copy goes through `tr()` with keys in all five languages (en/cs/pl/uk/bg) when built; PL/UK/BG follow the same meaning, "native but professional". Numbers come from `PLAN_LIMITS`, the trial length from the server (`trialDays`), never typed into the text. No guilt, always dismissible, one per visit (existing registry rules, WCW-D111).

### 3.1 Third shared space (new trigger `space_cap`)

Where: `/app/spaces` "New space" when `canCreateSharedSpace` says `owned_space_cap`.

| | EN | CS |
|---|---|---|
| Title | You already run {n} shared spaces | Už vedeš {n} sdílené prostory |
| Body | Free covers {n} shared spaces you run. Put Pro on one of them and it stops counting, so you can start this one. Everyone in that space gets Pro too. | Free pokrývá {n} sdílené prostory, které vedeš. Dej jednomu z nich Pro a přestane se počítat, takže můžeš založit tenhle. Pro pak má každý v tom prostoru. |
| Main button (trial available) | Try Pro free for {days} days | Vyzkoušet Pro na {days} dní zdarma |
| Main button (no trial left) | See Pro | Ukázat Pro |
| Second button | Not now | Teď ne |
| Small line | Or join someone else’s space: joining is always free. | Nebo se přidej k prostoru někoho jiného: přidat se je vždycky zdarma. |

Czech plural note: {n} = 2 → "2 sdílené prostory"; the copy only ever shows 2 while D71 stands. If the cap changes, use `trn` forms (1 sdílený prostor, 2–4 sdílené prostory, 5+ sdílených prostorů).

The main button opens the existing space picker (choose which of your spaces gets Pro), then the existing trial or checkout path with `?from=space_cap`. It never creates the new space first.

### 3.2 Space full (existing trigger `limit`, copy unchanged)

Already live (WCW-189): EN "{space} is full on Free" / "Pro makes room for up to {n} people in {space}, and it no longer counts toward your free spaces."; CS "Prostor {space} je ve Free plný" / "Pro udělá v prostoru {space} místo až pro {n} lidí a prostor se už nepočítá do tvých prostorů zdarma." No change proposed.

### 3.3 Second Pro space (only if M2 b, c or d)

Where: Pro page / checkout, when the person already pays for another space. Replaces the error "You already pay for Pro in another space".

| | EN | CS |
|---|---|---|
| Line above the price (M2 b) | You already have Pro in {other}. This is a separate Pro for {space}, at the same price. | Pro už máš v prostoru {other}. Tohle je samostatné Pro pro prostor {space}, za stejnou cenu. |
| Line above the price (M2 c) | Second space: half price, {price}. {other} stays as it is. | Druhý prostor za poloviční cenu: {price}. Prostor {other} zůstává, jak je. |
| Manage line | Each space has its own Pro. Cancel one any time; the others keep going. | Každý prostor má vlastní Pro. Kterékoli můžeš kdykoli zrušit, ostatní běží dál. |

## 4. Downgrade and grandfathering rules (unchanged, written down once)

1. A space that drops to Free keeps all people and all data. Nobody is removed, nothing is deleted or hidden.
2. Over a Free limit: existing members keep core collaboration (to-dos, lists, shopping, polls, plans, costs). Only new people, new invites and Pro-feature writes stop. This is more generous than Muse's "read-only beyond limit" and is what the contract and /terms already promise; keep it.
3. A space that stops counting because it had Pro counts again when Pro ends. If that puts the owner over 2, nothing is archived; they just can't create another until they're back under.
4. Any future tighter limit (M1 B/C): applies only to spaces created after the switch-on date (M4). Existing spaces over it keep working.
5. Lifting the one-Pro-space rule (M2 b) changes nothing for existing payers.

## 5. Build plan (after Plamen's yes; one PR each)

| PR | What | Owner | Needs |
|---|---|---|---|
| 1 | Count limit hits: `limit_hit_space_cap`, `limit_hit_member_cap` as aggregate counter steps (same table and FUNNEL_COUNT_ON switch as WCW-186; numbers only, no ids, no names). Parity test: `PLAN_LIMITS` numbers equal the SQL `free_cap_*`/`pro_cap` constants (test reads the latest migration). | Claude | migration card (counter steps), nothing red zone |
| 2 | M3 ii: `space_cap` trigger in `proMoments.ts` registry + sheet copy (5 languages) + space picker → trial/checkout `?from=space_cap`; tip not needed (not hidden). e2e on 390 px and desktop, EN + CS. | Claude | Plamen's yes on M3 |
| 3 | M2 b: drop the "one sponsored space per person" check in `billing_checkout_eligibility` (keep owner/admin, not personal, not already Pro); portal and Pro page show each space's Pro; copy 3.3. Contract line "one sponsored Pro space per purchaser" updated. | **Emilov** (payments) | Plamen's yes on M2, contract edit |
| 4 | Only if M1 B or C: limits in `PLAN_LIMITS` + SQL, grandfather date (M4), /terms + pricing page + landing copy, rollback flag. | Claude (app) + Plamen (legal) | Plamen's yes on M1, /terms yes |

Rollback: PR 2 rides the existing `NEXT_PUBLIC_PRO_TRIGGERS` switch and the `MOMENTS_ON` registry entry. PR 3 is one SQL function; restoring the old check restores the rule (existing extra subscriptions keep running).

## 6. Metrics and kill rules

| Metric | Source | Read |
|---|---|---|
| Limit hits per week, by cap | PR 1 counter steps | weekly export (WCW-186) |
| Limit hit → trial start, → paid, by cap | `moment_<t>_shown/_started` + checkout `?from=` | per trigger |
| Spaces per paying person; revenue per payer | Stripe / `space_subscriptions` (founder view) | monthly |
| Activation guardrail | `private.loop_metrics` partner_answer_rate, overlap_to_plan_rate; sign-up → first plan | weekly, 2 weeks before vs after each switch-on |

Kill rules: (1) any meter or new trigger where partner-answer rate or first-plan rate drops more than 10% relative over 2 weeks vs the 2 weeks before → switch it off or loosen it. (2) `space_cap` trigger under 1% trial start after 500 views → off (same as D111). (3) M2 b: if second-space refunds or complaints appear, pause the second purchase path and ask Plamen.

When to revisit M1 (new meters): after 500 limit hits in total or 8 weeks after PR 1, whichever is first. If under 5% of active Free spaces ever hit a cap, Free is generous and the next lever is a feature, not a meter; if over 30% hit it in their first two weeks, the cap is biting before the habit and should loosen.

## 7. Risks and unverified

- `BUSINESS_MODEL` (Muse's source) not found: if it has numbers that differ from D71, Plamen picks between them (M1).
- Number of people today who run 2+ shared spaces, or tried to buy Pro twice: **unknown** (not counted). PR 1 fixes the first.
- Stripe: separate subscriptions per space for one customer is standard, but whether the live Customer Portal lists several cleanly is **unverified** (Emilov to check in sandbox).
- Lifetime holders buying a second space would pay monthly/yearly for it; founding caps count spaces (groups), unchanged.
- EU withdrawal button finding (WCW-D112 D8) applies to every extra purchase as well.

## 8. Emilov's part (for a GitHub issue)

1. M2 b (if approved): remove the one-space rule from `public.billing_checkout_eligibility`; check `stripe-webhook` and `space_billing_status` with two live subscriptions for one customer; Pro page shows "Pro in {space}" per space; portal check in sandbox.
2. M2 c or d (only if Plamen picks them instead): new Stripe prices or coupon via `billing-setup`, price rows in `priceLadder.ts`, pricing page, /terms line.
3. You screen: list each space's Pro with its own manage line (copy 3.3).
