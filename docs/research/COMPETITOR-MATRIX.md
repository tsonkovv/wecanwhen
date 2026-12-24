# WeCanWhen: competitor matrix and market validation

**Research date:** 13 December 2026. **Checked against `main`:** 24 December 2026 (commit `5097a55`). **Shelf life:** pricing and paywall details change quickly, so re-check them every quarter.

This is the dated competitor matrix that `docs/founder-kit/CEO-MASTER-PROMPT.md` asks for (Market and competitive intelligence). It changes no product, pricing, privacy or scope decision. Section 7 maps each recommendation to what is already built.

**How to read this document.** Every claim has one of these labels:

- **[V] Verified:** from a first-party source (the company's site, help centre, newsroom or own App Store listing and replies) or from reputable press reporting company statements.
- **[R] Reported:** from a third-party tracker, review aggregator or comparison blog. It is directionally useful but unconfirmed. Some of these sources sell competing apps.
- **[I] Interpretation:** the author's reading of the evidence.
- **[H] Hypothesis:** a business bet that needs a test before you commit to it.

**Limits of this research.** The apps were not installed and their onboarding and paywall screens were not walked through. Statements about onboarding come from reviews and company material. No competitor publishes churn data, so the reasons customers cancel are inferred from public complaints and are labelled that way. Prices are US App Store or US web prices unless marked otherwise. Check the Czech and EU store listings before quoting a competitor's price in that market.

---

## 1. Summary

1. **Prices have settled around $40–45 a year or $4–5 a month** for consumer shared-planning apps (Howbout, TimeTree, FamilyWall, Cozi Gold, Splitwise Pro). AI tiers are a new layer above that, at about $80–100 a year (Cozi Max, Skylight Calendar Plus, FamilyHub Premium). [V/R]
2. **The biggest backlash in the category comes from taking away free functionality that users already relied on.** Cozi limited the free calendar to 30 days ahead, and Splitwise introduced a daily cap on new expenses. Users mostly complain about short notice and about losing something they had, not about the price itself. [R → I]
3. **Two-sided products are damaged when the paywall or growth mechanic falls on the *other* person.** Examples are Howbout's reported "add 3 friends to use the app" gate, Howbout requiring non-users to download the app to respond to an invite, and Cupla's free tier limiting how many of your partner's items you can see. [V/R → I]
4. **Calendar sync is both a top paid feature and a top source of complaints** (FamilyWall paywalls Google and Outlook sync; TimeTree and FamilyWall have reported sync failures). Being reliable at sync differentiates you more than having more features. [V/R → I]
5. **Calendars and money are still separate.** Planning apps don't split costs, and expense apps don't plan, so groups use two tools for one outing. Splitwise's daily cap has created a group of people actively looking for an alternative. [R → I]

**The three strongest opportunities for WeCanWhen** (details in §6, status on `main` in §7):

1. **No-install answers:** anyone can share their availability or respond to a plan from a link without an account, which turns every invite into acquisition. *Already built: Free Together and guest links.*
2. **A plan and its cost together:** attach "who pays and how we split it" to a plan. *Already built: costs on plans and the ledger.*
3. **A fair shared subscription with a public promise:** one person pays and the whole space benefits, and the company publicly promises never to take free features away. *Pricing is already per sponsored space. The promise page is drafted and waits on the founder. AI capture is not built.*

**Bottom line:** the research supports the direction already in `PRODUCT-CONTRACT.md` rather than changing it. The remaining value is in founder decisions on things that are already built (§7.2), not in new features.

---

## 2. The competitive set

| Level | Products | Why they matter to WeCanWhen |
|---|---|---|
| **Direct** (shared or social calendar) | Howbout, TimeTree, Cupla | They answer "when are we free?" for friends and couples |
| **Direct** (household organizer) | Cozi, FamilyWall | Shared calendar and lists for households and families |
| **Adjacent** (group money) | Splitwise, Tricount, Settle Up, Honeydue (couples finance) | They own "who owes what" after the plan |
| **Adjacent** (event and invites) | Partiful, GetTogether, Flaky, Hangs, Plandra | They own the invite and RSVP moment |
| **Substitutes** | Doodle, When2Meet, WhatsApp/iMessage group chats, Google Calendar sharing | The default behaviour you must beat: free and already installed |
| **Emerging** (AI family assistants) | Skylight (Calendar 2 and Sidekick, SMS Assistant), Ollie (SMS/iMessage), Cozi Max, FamilyHub | AI "capture anything into the calendar", usually without an app |

---

## 3. Competitor profiles

### Howbout: social calendar for friends (Gen Z)
- **Company and traction [V]:** London-based. Raised an **$8M Series A led by Goodwater** in September 2024 ([TechCrunch](https://techcrunch.com/2024/09/13/howbout-raises-8m-from-goodwater-to-build-a-calendar-that-you-can-share-with-your-friends)). The company has reported about 4–5M users. It says **more than 75% of users share their full calendar with at least one friend** ([Howbout blog](https://howbout.app/blog/howbout-moments/we-raised-8m-in-funding-led-by-goodwater-/)).
- **Pricing [R]:** free tier plus **Howbout+ at $3.99 a month or $39.99 a year** (App Store snapshot, April 2026) ([App Pricing Lab](https://apppricinglab.com/app/apple/1477248221)). Howbout says prices vary by country and platform [V] ([Howbout help](https://howbout.app/get-help/what-is-howbout/)).
- **Free vs. paid [R]:** Howbout+ adds personalisation and "additional planning features". A "locked feature" paywall pattern is documented ([Lazyweb](https://www.lazyweb.com/flow/howbout/locked-feature-paywall)).
- **Acquisition [V/R]:** link invites work for non-users, **but non-users must download the app to respond** ([Silicon Canals](https://siliconcanals.com/social-calendar-app-howbout-secures-e7-1m/)). TikTok content made to look user-generated, which aims to get people tagging friends in the comments (podcast with a Howbout representative, [Buzzsprout](https://www.buzzsprout.com/2508383/episodes/17703459)). In early stages, 75% of growth was organic ([Tech Funding News](https://techfundingnews.com/howbouts-strong-organic-growth-helps-secure-a-1-million-seed-round/)).
- **Complaints [R]:** a forced invite barrier ("add 3 friends to use app") and privacy concerns, including calendar data being removed when the app was deleted ([unitQ](https://unitq.com/unitq-scorecards/howboutsocialeventplanner), [Trustpilot](https://www.trustpilot.com/review/howbout.app)).
- **[I]** Howbout's growth engine is strong, but users experience the forced invite as a toll. It also depends on everyone joining the app, which is weak for mixed groups (for example, one partner, parents, or a friend who won't install anything).

### Cupla: couples shared calendar
- **Pricing [R]:** Premium is about **$4.99–5.99 a month**, with an annual plan and regional pricing and a free trial mentioned ([App Store NZ](https://apps.apple.com/nz/app/cupla-couples-shared-calendar/id1557764033), [Morgen](https://www.morgen.so/fr/blog-posts/shared-calendar-app-for-couple)).
- **Free vs. paid [R]:** the free plan includes day and schedule view, to-dos, key dates and countdowns, and a date planner. **Premium adds month view, removes limits on viewing your partner's items, and raises AI usage limits** ([Position Is Everything](https://www.positioniseverything.net/tools/cupla/)).
- **Integrations [R]:** Google, Apple, Outlook, iCal subscriptions and the Android calendar.
- **Complaints [R]:** in an analysis of 1–3★ reviews across five couples apps including Cupla, **28% concerned paywalls and 16% concerned sync failures**. The figures are not broken out for Cupla ([Unstar](https://unstar.app/blog/paired-lasting-love-nudge-evergreen-cupla-couples-apps-ranked-2026)).
- **[I]** Gating month view and your partner's items puts the paywall on the core value of a couples calendar. That is a risky placement, and it is a gap WeCanWhen can position against.

### TimeTree: mass-market shared calendar
- **Scale [V]:** the App Store listing says "loved by 65 million users" ([App Store](https://apps.apple.com/PH/app/id952578473)).
- **Pricing [V]:** Premium launched at **$4.49 a month (first month free) or $44.99 a year** ([TimeTree Newsroom](https://timetreeapp.com/intl/en/newsroom/2022-04-19/timetree-premium)). Regional prices vary [R].
- **Free vs. paid [V/R]:** the free tier is fully usable but has ads. Premium removes ads and adds file and photo attachments, a vertical hourly view, event pinning and support.
- **Complaints [R]:** **video ads that play audio**, and Google Calendar sync issues. TimeTree itself listed a February 2026 Android bug in which Google-connected events may not display [V] ([TimeTree support](https://support.timetreeapp.com/hc/en-us/articles/360000329822-Bug-Report), [Marlvel](https://marlvel.ai/intel-report/productivity/works-jubilee-timetree)).
- **[I]** TimeTree's model is "pay to remove annoyance". It works at very large scale, and at small scale it is a poor model.

### FamilyWall: family organizer
- **Pricing [V/R]:** **$7.99 a month or $44.99 a year (US), after a 30-day free trial**. In the EU, about €39.99 a year ([App Store](https://apps.apple.com/us/app/id496889629), [ToolGuide](https://toolguide.io/en/tool/familywall/)).
- **Free vs. paid [V/R]:** the free tier includes a shared calendar, lists, recipes, messaging and a gallery. **Premium includes budget, meal planner, documents, locator, Google and Outlook sync, and 25 GB of storage (versus 100 MB)** ([FamilyWall support](https://support.familywall.com/en/support/solutions/articles/47001239196-what-is-included-in-familywall-premium-)).
- **Complaints [R]:** "lacking functionality" and Outlook not connecting. Reception is mostly positive (an NLP aggregate puts it at about 83% positive) ([JustUseApp](https://justuseapp.com/en/app/496889629/familywall-familienplaner/reviews)).
- **[I]** FamilyWall's monthly price is about 1.8× its annual price per year, which pushes users strongly towards annual plans. Its paywall gates *power features*, not participation, which is a healthier pattern.

### Cozi: household organizer, the incumbent
- **Pricing [V]:** **Cozi Gold is $39 a year** (web or in-app) ([Cozi](https://cozi.com/cozi-gold)). **Cozi Max** adds AI Event Import, AI Recipe Creator and AI Meal Planner [V] ([Cozi compare plans](https://www.cozi.com/compare-plans/)), at about $79.99 [R].
- **Free tier change [R]:** **the free calendar is limited to viewing and adding events within the next 30 days**. Users complained about very short notice and said current users should have been grandfathered. Trustpilot shows 2.5★ from 13 reviews ([Trustpilot](https://ca.trustpilot.com/review/cozi.com), [ToolGuide](https://toolguide.io/en/tool/cozi/)).
- **[I]** This is the clearest example in the category of how to create backlash. **[I]** Cozi Max shows that an incumbent believes families will pay twice the base price for AI capture.

### Splitwise: group expenses
- **Free limit [V]:** in its official App Store reply, Splitwise says **"you can add up to four new expenses per day"** ([App Store US](https://apps.apple.com/us/app/splitwise/id458023433)). Reviews also report a 10-second wait between entries [R].
- **Pro [R]:** about **$4.99 a month or $39.99 a year** in the US, and some sources say $49.99 a year ([getfinny](https://getfinny.app/blog/splitwise-pricing-2026)). Pro adds unlimited expenses, no ads, currency conversion and search.
- **Backlash [R]:** reviewers say the change made the app "useless for occasional users" and that they received no notice, and people are actively looking for alternatives ([Kimola](https://kimola.com/reports/splitwise-app-feedback-report-uncover-user-insights-google-play-en-144452), [IT Voice](https://www.itvoice.in/splitwise-has-introduced-restrictions-on-the-number-of-free-expenses-users-can-add)). **Tricount** is reportedly free with no caps [R].
- **[I]** Expenses come in bursts (a trip, a dinner), so a *daily* cap lands at exactly the moment users get value. That makes it a cancellation trigger.

### Emerging and adjacent
- **Partiful [R]:** guests can **RSVP with no account, no app and no email**. Free features include date polls, reminders and co-hosts, and it added paid ticketing (June 2026). It is weak on logistics and polls ([Party Plan Checklist](https://www.partyplanchecklist.com/party-planning-app/), [GetTogether](https://gettogetherplanner.com/blog/best-free-event-planning-apps-for-friend-groups)).
- **Skylight [V/R]:** launched Calendar 2 hardware in January 2026 ([TechCrunch](https://techcrunch.com/2026/01/07/skylight-debuts-calendar-2-to-keep-your-family-organized)). **Skylight Plus costs $39.99 a year and Calendar Plus $79 a year** (App Store), covering Magic Import, meal planning and the Sidekick AI. It also offers an SMS-only Assistant ([Skylight](https://myskylight.com/en-gb/products/calendar-skylight-plus), [Skylight Assistant](https://assistant.myskylight.com/lp)).
- **Ollie [R]:** a family assistant that runs in iMessage or SMS, with no app ([Carly](https://www.usecarly.com/blog/best-ai-family-calendar-apps/)).
- **FamilyHub [V]:** Plus costs $49.99 a year and Premium $99.99 a year (AI voice and briefings) ([App Store](https://apps.apple.com/us/app/id6764392043)).
- **Plandra [V]:** group events with dates, places and "who handles what", expense splitting with receipts, and Google or Apple calendar sync. Free with in-app purchases. Premium is described as adding shared albums, real-time location and AI planning tools, with no prices shown ([App Store](https://apps.apple.com/app/plandra/id6749086314)). It covers much of the same ground as WeCanWhen's friends and trips workflows, so watch it.
- **Plnr [R]:** the CEO brief's starting link (goplnr.app) could not be matched to one product. A trip planner "PLNR" (plnr.guide) and a Google Play "Plnr: Group Event Planner" both exist, and neither lists prices. Unverified.
- **Honeydue [R]:** couples finance that is free (optional tips of $1–10), with bill reminders on a shared calendar and per-account privacy controls ([CNBC](https://www.cnbc.com/select/honeydue-budgeting-app-review/), [Experian](https://www.experian.com/blogs/ask-experian/honeydue-app-review/)).
- **[I] Trend:** "capture anything without opening an app" (SMS, screenshots, email-to-calendar) is where money is moving. It is a fast follow for WeCanWhen, not the place to lead.

---

## 4. Comparison tables

### Pricing and paywall model

| Product | Free tier | Paid (US, approx.) | What the paywall gates | Model |
|---|---|---|---|---|
| Howbout | Yes | $3.99/mo · $39.99/yr [R] | Personalisation and extra planning | Feature unlock |
| Cupla | Yes (limited) | ~$4.99–5.99/mo [R] | **Month view, partner items, AI** | Core-value gating |
| TimeTree | Yes, with ads | $4.49/mo · $44.99/yr [V] | Ads, attachments, views | Annoyance removal |
| FamilyWall | Yes | $7.99/mo · $44.99/yr [V] | Sync, locator, budget, storage | Power features |
| Cozi | Yes, with ads, 30-day horizon | Gold $39/yr [V], Max ~$80 [R] | **Calendar horizon**, ads, AI | Restriction and AI tier |
| Splitwise | 4 expenses/day [V] | ~$39.99–49.99/yr [R] | **Volume cap** | Usage cap |
| Partiful | Yes, generous | Ticketing fees [R] | Ticketed events | Transaction |
| Skylight | App with device | $39.99–79/yr [V] | AI import, meals, rewards | Hardware and subscription |

### Capability comparison (★ = strong, ◐ = adequate or partial, ○ = weak or absent, ? = unverified)

| Capability | **WeCanWhen (main)** | Howbout | Cupla | TimeTree | FamilyWall | Cozi | Splitwise | Partiful |
|---|---|---|---|---|---|---|---|---|
| "When are we all free?" overlap | ★ Find time (WCW-007), Free Together (WCW-032) | ★ | ◐ | ○ | ○ | ○ | ○ | ◐ (date polls) |
| Non-user can respond without installing | ★ guest links, `/t`, `/vote` (WCW-009, WCW-153, WCW-172) | ○ (download needed) | ? | ? | ? | ? | ◐ | ★ |
| Couples-specific (shifts, date ideas, key dates) | ◐ shift painting (WCW-056), couples page (WCW-080) | ○ | ★ | ○ | ○ | ○ | ○ | ○ |
| Household lists and meals | ★ lists, chores, budget (WCW-077/082); meals in hidden beta (WCW-212) | ○ | ◐ | ◐ | ★ | ★ | ○ | ○ |
| Two-way external calendar sync | ◐ one-way: `.ics` import on the device (WCW-041) and `.ics` export (WCW-030), no live sync | ◐ | ◐ (5 sources) | ◐ (reported issues) | ◐ (paid) | ◐ | n/a | n/a |
| Cost splitting tied to a plan | ★ ledger and costs on plans (WCW-008, WCW-052, WCW-216/217) | ○ | ○ | ○ | ◐ (budget, paid) | ○ | ★ (not tied to plans) | ○ |
| AI capture (screenshot/email → event) | ○ typed text only ("Dinner Fri 7pm", WCW-069) | ? | ◐ (AI, limited) | ○ | ○ | ◐ (Max) | ○ | ○ |

WeCanWhen ratings are taken from `operations/BACKLOG.md` on `main` (24 December 2026). Several of these features are built but still in review or behind a flag, so check `RELEASE-STATUS.md` for what is live before quoting any of them publicly.

**[I]** No competitor combines **availability overlap, no-install participation and plan cost-splitting**. WeCanWhen has all three built. The open gaps against competitors are live two-way calendar sync and AI capture.

---

## 5. Cross-cutting findings

### 5.1 Onboarding and acquisition
- **[V/R]** Howbout grows through invites and calendar sharing, but makes non-users download the app to respond, and reportedly gates usage until you add friends.
- **[R]** Partiful grows by letting guests RSVP without an account, so every guest sees the product with no friction.
- **[I]** A product with no single-player value has to force invites. A product with single-player value (for example, import my calendar and see my week) can make invites optional and still grow, as long as the invite is the natural next step.

### 5.2 Paywall placement: what has worked and what has caused backlash

| Pattern | Examples | Evidence of user reaction |
|---|---|---|
| Removing annoyances (ads) | TimeTree, Cozi | Tolerated, but audio and video ads drive complaints [R] |
| Power and admin features for the payer | FamilyWall (sync, locator, budget) | Low complaint volume [R] |
| AI premium tier | Cozi Max, Skylight, FamilyHub | Too new to judge, but incumbents are betting on it [V] |
| **Caps on core use** | Splitwise (daily cap), Cozi (30-day horizon) | **Strongest backlash and active alternative-seeking** [R] |
| **Gating the partner's or other party's view** | Cupla (partner items), Howbout (forced invites) | "Free tier feels like a demo" and "insulting" reviews [R] |

### 5.3 Why customers appear to cancel or leave (inferred, not measured)
1. **Free functionality removed or capped after they came to rely on it**, especially with little notice (Cozi, Splitwise). [R]
2. **Intrusive ads**, especially video with audio (TimeTree). [R]
3. **Sync failures**, where a partner sees stale data and the calendar can't be trusted (TimeTree, FamilyWall, and the couples category generally). [R]
4. **The other person never adopts the app.** [H] This is not directly evidenced, but it is the structural risk of every two-sided app, and it explains why Howbout forces invites.
5. **Low frequency of use doesn't justify a subscription** ("pricey if you only use occasionally", TimeTree reviews). [R]

### 5.4 Features customers appear willing to pay for
- **Reliable two-way sync with Google and Outlook** (FamilyWall paywalls it, and complaints show how much it matters). [V/R]
- **AI capture and import** (Cozi Max, Skylight Magic Import, FamilyHub Premium all sit at about 2× the base price). [V] Whether customers actually take these tiers up is unverified. [H]
- **No ads.** [V]
- **Removing volume caps**, which people pay for reluctantly and resent. [R]
- **[I]** People pay to remove a hassle or gain convenience. They resent paying to regain basic participation.

### 5.5 Missing functionality across the category
- Availability answered by people who don't use the app (one partner, parents, a friend who won't install anything).
- A plan and its cost in one place ("dinner Friday, €35 each, Ana paid").
- Fair availability between couples and households ("we haven't had a free evening together in 3 weeks").
- Clear privacy controls over **which details a friend sees** (free/busy versus event names). Howbout has had privacy complaints. [R → I]

---

## 6. The three strongest opportunities

These were written before the research was checked against `main`. All three turned out to be directions the product already takes, which is independent support for the contract. Each one says what is already built and what is left.

### Opportunity 1: no-install "When can we?" links ★ highest priority
**Insight:** Howbout needs everyone on the app, Doodle and When2Meet are throwaway tools, and Partiful has shown that no-account RSVP spreads. [V/R → I]
**Bet [H]:** a link where anyone can mark when they're free in under 20 seconds, with no account, produces more completed plans and more sign-ups than making people download an app.

- **On `main`:** built. Free Together `/t` (WCW-032, WCW-143, WCW-144), the 10-second partner answer (WCW-172), the recipient moment (WCW-182), guests voting by name on `/vote` (WCW-153) and scoped guest links (WCW-009). The contract already says guests answer without installing.
- **Left to do:** nothing to build. Read the numbers once they arrive, using the funnel view in WCW-158 and WCW-186.
- **Signal to look for:** a response rate of 50% or more per link, and at least 10% of web responders signing up within 7 days. These thresholds are guesses to compare against the first live cohort, not targets.

### Opportunity 2: a plan and its cost together (not another Splitwise)
**Insight:** Splitwise's daily cap is pushing users away, and no calendar app ties a split to a plan. [V/R → I]
**Bet [H]:** groups will use cost splitting that is tied to a plan they already made, because it finishes the job the plan started.

- **On `main`:** built. The expense ledger and settlements (WCW-008), "who's in" on plans flowing into the cost split (WCW-052), and Costs together (WCW-216, WCW-217). The contract keeps basic splits free, and WCW-D61 rules out daily limits.
- **Left to do:** nothing to build before launch. Measure how many confirmed plans with 3 or more people get a cost.
- **Withdrawn from the first draft:** a "Split the cost" fake door is pointless now that the feature exists. An ad test naming Splitwise would conflict with WCW-D78 (copy names no competitor) and is spending, so it is not proposed.
- **Don't widen before launch:** debt simplification, multi-currency or bank connections.

### Opportunity 3: a fair shared subscription with a public promise
**Insight:** price points cluster around $40 a year, AI tiers around $80 a year, and the strongest negative sentiment comes from gating the *partner* or restricting free functionality after people rely on it. [V/R → I]
**Bet [H]:** one sponsor paying for a whole shared space, plus a published promise that free features stay free, converts and retains better than per-person, cap-based paywalls.

- **On `main`:** pricing is already per sponsored space, with members benefiting inside it (contract, WCW-D72, WCW-D120). The paywall versus 7-day trial A/B test is built and switched off until checkout is live (WCW-060). The trust promise is decided in principle (WCW-D61) and drafted at `/promise`, but unpublished (WCW-051).
- **Price check:** the contract's €39.99/year and €4.99/month sit at the low end of the competitor band ($39.99–44.99/year; $3.99–7.99/month). Nothing in this research argues for changing them.
- **Withdrawn from the first draft:** the per-person versus couple price test (it contradicts the per-space contract) and the "Add from screenshot" fake door (the contract allows no promises of unbuilt functionality).
- **Left to do:** the founder and legal decision on publishing `/promise` (§7.2).

---

## 7. What this means for the current build

### 7.1 Recommendation → status on `main`

| Research recommendation | Status on `main` (24 Dec 2026) | Evidence |
|---|---|---|
| Guests answer without an account or install | Built | WCW-009, WCW-032, WCW-153, WCW-172, WCW-182; contract |
| Measure link → answer → space → first plan → kept → trial → paid | Built, in review | WCW-158, WCW-186 (merged), WCW-014, WCW-105 |
| No "add N friends" gate before using the app | Holds | First run (WCW-042): the People step picks who a space is for and invites nobody (`src/components/app/Onboarding.tsx`) |
| Friends see free/busy only by default | Contract rule | PRODUCT-CONTRACT.md ("free/busy only by default; unknown is not free") |
| Partner nudge if the invite isn't answered | Built, in review | WCW-157 (nudge after 24 h) |
| Weekly "time together" nudge | Built, PR open | WCW-199 (weekly streak and recap) |
| Never paywall participation; no ads | Contract rule | PRODUCT-CONTRACT.md, WCW-D61 |
| Pay per shared space, not per person | Contract rule | WCW-D72, WCW-D120 |
| Show the paywall after "aha", not during onboarding | Built, off | WCW-060 (waits on checkout) |
| "Free stays free" public promise | Drafted, unpublished | WCW-051, WCW-D61 |
| Search pages for couples and trip costs | Live and indexed | WCW-080, WCW-D78 (approved 2026-12-16) |
| Sync reliability with a visible "last synced" | Built | You screen sync state with time (WCW-071) |
| Live two-way Google/Outlook calendar sync | **Not built** (one-way `.ics` import and export only) | WCW-030, WCW-041 |
| AI capture (screenshot, email or pasted text → plan) | **Not built** (typed-text parsing only) | WCW-069 |

### 7.2 Decisions for the founder (nothing is changed by this document)

1. **Publish `/promise` (WCW-051).** This research adds first-party evidence to WCW-D61. Splitwise's own App Store reply confirms a four-expenses-a-day free limit, and Cozi users report short-notice loss of the free calendar beyond 30 days. A published promise turns competitors' biggest source of backlash into a trust signal at low cost. It still needs the founder's yes and a lawyer's check, as WCW-D61 requires.
2. **After launch, decide whether to explore live two-way calendar sync.** It is the most-paid-for and most-complained-about feature in the category. It is a privacy and scope change (calendar access scopes), so it needs a decision record. Not for launch.
3. **After launch, decide whether to explore AI capture.** Incumbents price it at about 2× base (Cozi Max, Skylight Calendar Plus, FamilyHub Premium). It means sending user content to an AI provider, so it needs a privacy decision and a cost estimate. Not for launch.

### 7.3 Before launch, don't widen
Scope that already exists (ledger, budget, meals beta) is enough for launch. This research gives no reason to add debt simplification, multi-currency, bank connections, location tracking, a chat feed beyond comments, hardware or display apps, or an AI assistant before launch.

---

## 8. Threats to monitor
- **Howbout adding web or no-install responses** would erode Opportunity 1. Its $8M funding means it could do this quickly.
- **Plandra** already combines group events, expense splits and calendar sync, and lists AI planning as premium. It is the closest emerging overlap with WeCanWhen's friends and trips workflows.
- **Google or Apple shipping "find a time with friends"** in the native calendars, which is the substitute with zero friction.
- **Partiful expanding into recurring friend-group scheduling.**
- **AI assistants over SMS (Skylight Assistant, Ollie)** making app-based capture look outdated.
- **Watch quarterly:** competitor pricing pages and App Store prices (US, EU and CZ), Splitwise's free limits, Cozi's free horizon, and Howbout, Partiful and Plandra changelogs.

---

## 9. Hypothesis register (read against live data after launch)

| # | Hypothesis | How to check, with what is already built | Signal |
|---|---|---|---|
| H1 | No-install answers drive confirmed plans and sign-ups | Free Together funnel (WCW-158, WCW-186) | ≥50% of links answered, ≥10% of answerers sign up in 7 days |
| H2 | Groups use cost splitting tied to plans | Share of confirmed 3+ person plans with a cost (WCW-052, WCW-216) | ≥15% of such plans |
| H3 | A free trial converts better than a hard paywall | WCW-060 A/B test, once checkout is live | Trial arm paid conversion at least equal, with fewer bounces at the paywall |
| H4 | The partner not joining is the main churn driver | Day-30 retention for spaces with 2+ active members against solo users | Paired retention at least 2× solo |
| H5 | A published "free stays free" promise lifts trust and conversion | Before/after trial-start rate once `/promise` is live (WCW-051) | Higher trial starts with no rise in refunds |
| H6 | Live calendar sync and AI capture are worth paying for | Post-launch interviews and support requests, before any build | Repeated unprompted asks from paying or trialling spaces |

The thresholds are first guesses to compare against the first live cohort, not targets. Record any change to targets in `operations/DECISIONS.md` (founder).
