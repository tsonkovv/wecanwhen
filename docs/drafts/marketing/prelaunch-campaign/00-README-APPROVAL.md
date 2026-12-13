# WCW-024 · Immediate pre-launch campaign: approval pack

**Status: Draft · for founder review · nothing published, scheduled, sent or paid for.**
Drafted 2026-12-13 by Claude (marketing role, `.claude/agents/marketing.md`). Brand: v2 (`docs/brand/BRAND-V2.md`, WCW-D21). Release facts: `RELEASE-STATUS.md` 0.3.1.

## What is in this folder

| # | Deliverable | File |
|---|---|---|
| 1 | Social profile descriptions (TikTok, Instagram, YouTube, Threads, X, Facebook, LinkedIn) | `01-profiles.md` |
| 2 | 14-day publishing calendar | `02-calendar-14-day.md` |
| 3 | Ten short-form video scripts (V01–V10) | `03-video-scripts.md` |
| 4 | Five branded carousels (C1–C5): copy + **rendered 1080×1350 PNG slides** | `04-carousels.md`, `assets/carousels/` |
| 5 | Three pinned introduction posts (P1–P3) | `05-pinned-posts.md` |
| 6 | Landing-page waitlist campaign (page copy, form, consent, emails, tech handoff) | `06-waitlist-campaign.md` |
| 7 | Beta tester recruitment campaign | `07-beta-recruitment.md` |
| 8 | Referral and invitation growth strategy | `08-referral-growth.md` |
| 9 | Community engagement plan and reply bank | `09-community-plan.md` |
| 10 | Performance tracking system (spreadsheet + how to use it) | `10-tracking.md`, `assets/WCW-024-tracker.xlsx` |

`render/` holds the script that draws the carousel slides from brand v2 tokens, so copy changes can be re-rendered (`node render/render-carousels.cjs`).

## The three status labels (used everywhere in this pack)

Every piece of content that shows the product carries exactly one of these. They come from `RELEASE-STATUS.md`, not from the design boards.

| Label (on-screen text) | Means | What it may show today |
|---|---|---|
| **`Early preview · works on one phone today`** (lime chip, check icon) | **Released** in the free early preview at wecanwhen.app (0.3.x). Built and tested. Local-only: one person uses it on one device; data stays on that phone. **This is not the commercial launch.** | Find time (you enter everyone's free/busy, incl. night-shift presets; unknown is never free) · plan from a window · date polls with voting **on one phone** · calendar · tasks · shopping list · notes · expense splits and settle-up · offline · add to Home Screen · light/dark · export/delete |
| **`Beta · invited testers only`** (lilac chip) | Being tested by invited people. **No beta exists yet, so this label is not used until the founder opens one** (see `07-beta-recruitment.md`). | Nothing today |
| **`Concept preview · in development`** (coral chip) | Designed or planned, **not built**. Illustration only. | Accounts, sharing between phones/sync, invites, guest vote/RSVP links, Czech UI, notifications, Pro, meal planning, trips, widgets |

Words we never use before launch approval: "out now", "launched", "download", "App Store", "Google Play", "get the app", "start your trial", "sign up" (for accounts that don't exist), "join X couples", any number of users, any review or quote attributed to a user.

Allowed: "follow the build", "join the waitlist" (only once it works, see below), "try the early preview" (only if you approve CTA option B), "coming next", "we're testing", "in development".

## Release-state check (2026-12-13)

| Fact | Source | Effect on content |
|---|---|---|
| wecanwhen.app serves the 0.3.x release build (brand v2), live-checked | RELEASE-STATUS.md "Live now" | The early preview is real and can be linked **if you choose** (CTA B). |
| All data stays on the device; people in a space are names, not accounts; no sync, invites, guest links, Czech UI, push or billing | RELEASE-STATUS.md "Sample or local only" | Every "friends vote on their own phones" moment is **Concept preview**. Scripts are written so the live part and the concept part are separate shots with separate labels. |
| Pro shown as "coming later", not purchasable; prices are unapproved hypotheses | PRODUCT-CONTRACT, WCW-D08 | No prices anywhere in this pack. "Free to try" only refers to the preview. |
| No waitlist, no form backend, no email tool, no consent copy approved | RELEASE-STATUS.md, master prompt | Waitlist CTA is **blocked** until WCW-024a ships and you approve the consent text. Until then the calendar uses the fallback CTA in every row. |
| Handles not registered/verified; trademark clearance pending | BRAND-V2, PRODUCT-CONTRACT | `[HANDLE]` placeholder everywhere. Publication waits for clearance. |
| Real-device install not verified (WCW-011) | RELEASE-STATUS.md | No video says "install in two taps" as fact until you've done it on a real iPhone and Android. Scripts that show install are marked *needs device check*. |
| **Inconsistency:** RELEASE-STATUS.md says "Live now … 0.3.x, checked" at the top and "v0.2.0 … live check pending" in the GitHub section | RELEASE-STATUS.md | Please have the developer remove the stale 0.2.0 paragraph before any CTA B post goes out. |

## Approval queue: what needs your decision

Tick in this file (or comment on the PR). Nothing moves to "Ready to schedule" without these.

**Blocking all publication**
- [ ] D1 · Brand clearance: trademark/logo clearance for "WeCanWhen" and the v2 mark is acceptable for public social use.
- [ ] D2 · Handles: register and confirm one handle on TikTok, Instagram (and any secondary platforms you want). Candidates in `01-profiles.md`. Replace `[HANDLE]`.
- [ ] D3 · Face of the account: founder on camera (P1, V10 need it) **or** faceless (every script has a faceless version).

**Choosing the call to action**
- [ ] D4 · CTA phase now: **A** "Follow the build" only, or **B** also "Try the free early preview at wecanwhen.app (works on one phone)". Recommendation: **B from Day 1**, because the preview is live, real and honest about its limits, and it gives people something to do today. If you choose A, nothing else changes; the calendar's fallback column already works.
- [ ] D5 · Waitlist: approve building WCW-024a (spec in `06-waitlist-campaign.md`) and the consent text. Switch CTAs to "Join the waitlist" only after the developer confirms the form works end to end on a real phone and you have tested the confirmation email.
- [ ] D6 · Beta: approve the beta plan's shape (closed, invited pairs/groups, starts only when sync + invites exist), or defer the whole beta campaign. The pre-beta "device tester" ask (Phase 0) can run now if you approve it.
- [ ] D7 · Referral rule: "We invite people to the beta together with the people they plan with" (no queue-jumping, no prizes). Approve or change.

**Per asset**
- [ ] D8 · Product visuals: original illustrations (default, rendered in this pack) or real screen recordings with developer-approved fictional demo data.
- [ ] D9 · Music: original/commercial-library audio only. Confirm which library account you use.
- [ ] D10 · Experiments: approve the two hook tests (V01 and V02) in `10-tracking.md`.
- [ ] D11 · Czech: run Czech variants for pinned posts (native proofread needed), or English only for now.
- [ ] D12 · Paid promotion: **none planned**. Any boost needs a separate approval with budget, audience and the exact post.
- [ ] D13 · Posting account, date, time and time zone (Europe/Prague) for each post. Nothing is scheduled.

## Handoffs

| To | Request | Why | Acceptance | Priority |
|---|---|---|---|---|
| Developer | WCW-024a waitlist form + double opt-in (spec in file 06) | Every waitlist CTA depends on it | Form submits from a real phone, confirmation email arrives, unsubscribe works, row visible only to admins, release guard passes | P1 |
| Developer | Fix the stale 0.2.0 paragraph in RELEASE-STATUS.md | Content may only claim what that file says | One consistent live statement with date and evidence | P1 |
| Developer | Approve a fictional demo dataset for screen recordings (names Alex, Sam, Jo, Mira, Tom; no real data) | Real recordings look better than illustrations | Dataset loads via "demo data" in onboarding; recording shows no personal data | P2 |
| Founder | Real iPhone + Android install check (WCW-011) | V09/C4 mention Home Screen install | Founder confirms both | P1 |
| CEO | Confirm audience order (shift couples first, friends second) and Czech yes/no | Calendar mix depends on it | Written confirmation in DECISIONS.md | P2 |

## Rules followed in every draft
- All people, names, chats, schedules and amounts are fictional and written for this pack. No real screenshots, no private household data (WCW-D19).
- No invented testimonials, user counts, waitlist totals, reviews, results or capabilities. "Comment if…" prompts ask for real stories; any repost of a real comment needs the person's permission.
- Status is never shown by colour alone: every chip has text and an icon.
- AI-generated imagery or voices, if you use any, get the platform's AI label.
