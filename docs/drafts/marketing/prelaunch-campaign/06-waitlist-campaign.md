# 6 · Landing-page waitlist campaign

**Status: Draft · BLOCKED for publication** until (1) the developer builds and verifies WCW-024a, (2) you approve the consent and privacy text, (3) you test the confirmation email yourself on a real phone. Until then, no post says "join the waitlist".

## Positioning: what the waitlist is for
The early preview already works on one phone. The waitlist is for the thing people actually need to plan together: **the shared version** (accounts, sharing between phones, invites). That makes the waitlist honest and specific:

> **The planner works on your phone today. Planning *together* is next.**
> Join the waitlist and we'll tell you when you can invite your partner, your flat or your friends.

We never say "limited spots", "only X places left", "secure your spot" or show a counter (master prompt: no fake scarcity, no invented numbers). Even a real counter stays off until you decide to show it.

## Landing page section (copy for `src/app/page.tsx`, placed after the overlap demo and in the final CTA band)

**Section id:** `waitlist` (so links can use `wecanwhen.app/#waitlist`)

- **Eyebrow:** Coming next
- **Headline:** Plan it *together*.
- **Body:** Right now WeCanWhen works on one phone: you add everyone's free and busy times yourself. Next, your partner, flatmates and friends add their own, from their own phones. Leave your email and we'll tell you when sharing is ready.
- **Field 1:** Email (required) · placeholder `you@example.com`
- **Field 2 (optional, single choice):** "Who would you plan with first?" → `My partner` · `My household / flatmates` · `My friends` · `A trip group` · `Someone else`
- **Field 3 (optional checkbox, separate consent):** "I'd like to help test the shared version before it's public (we'll ask a few questions first)." → feeds `07-beta-recruitment.md`
- **Consent checkbox (required, unticked by default):** "Email me about WeCanWhen's launch and early access. I can unsubscribe in one click."
- **Under the button (small):** "We store your email and answers only to contact you about WeCanWhen. No ads, no sharing with others. [Privacy notice]"
- **Button:** `Join the waitlist`
- **Success state (after submit, before confirmation):** "Almost there: check your inbox and confirm your email. (Nothing there? Check spam, or try again.)"
- **Confirmed page (`/waitlist/confirmed`):** "You're on the list. 💜 We'll email you when you can plan together. Until then, the early preview works on your phone: [Open WeCanWhen]. Want your person to know too? [Share WeCanWhen]" (share = Web Share API with the plain site URL, see `08-referral-growth.md`)
- **Error state:** "That didn't go through. Check your connection and try again." (No technical details.)

**Hero tweak (optional, same page):** keep "Try the demo"; add a secondary text link "Planning together is coming → Join the waitlist" that scrolls to `#waitlist`.

**Do not change** the pricing section: Pro stays "coming later", no prices.

## Czech variant (if D11 = yes; needs native proofread, and only once the page has a language switch)
Headline: "Plánujte *spolu*." · Body: "Teď WeCanWhen funguje na jednom telefonu: časy všech zadáváte sami. Brzy si je partner, spolubydlící i přátelé zadají sami, ze svých telefonů. Nechte nám e-mail a dáme vám vědět." · Button: "Chci na waitlist" (or "Přidat se") · Consent: "Posílejte mi e-maily o spuštění WeCanWhen a předběžném přístupu. Odhlásit se můžu jedním kliknutím."

## Email sequence (double opt-in + nurture). Plain text first; brand v2 header optional.

**E0 · Confirm (sent immediately)**
- Subject: `Confirm your spot on the WeCanWhen waitlist` · Preheader: `One tap and you're in.`
- Body: "Hi! Tap below to confirm you want emails about WeCanWhen's launch and early access. [Confirm my email] If this wasn't you, ignore this email and we won't contact you again. — WeCanWhen"

**E1 · Welcome (on confirmation)**
- Subject: `You're on the list 💜` · Preheader: `Here's exactly where we are.`
- Body:
  > Thanks for joining. Straight answers about where WeCanWhen is:
  > ✓ Works today (early preview, free): find time, date polls, calendar, lists, notes and cost splits, on one phone. [Open wecanwhen.app]
  > ✎ In development: accounts and sharing between phones, so the people you plan with can join you.
  > We'll email you when sharing is ready. No dates promised; we'd rather be right than early.
  > One question, if you have 10 seconds: **what's the hardest thing about planning with your people?** Just hit reply. We read every answer.
  > — [FOUNDER FIRST NAME], WeCanWhen
  > [Unsubscribe]
- If "help test" was ticked: add "You also said you'd like to test the shared version. We'll send a short form when testing opens."

**E2 · +5 days · Relatable + preview tip**
- Subject: `The "unknown is not free" rule` · Body: short story of the fictional friend Tom (from V08), the product rule, one tip for the preview (add your shifts with the night-shift preset), and "reply with your group's Tom story (we'd only share it with your permission)". Unsubscribe link.

**E3 · +12 days · Build update (only real news)**
- Subject: `What we built this fortnight` · Body: 3 bullets from RELEASE-STATUS.md changes since E1, labelled ✓ / ✎. **If nothing shipped, skip E3**; don't send filler.

**E4 · Launch or beta email**: drafted later from real status; never pre-written with promised dates.

Every email: sender = a real address you control (e.g. `hello@wecanwhen.app`, needs mailbox + SPF/DKIM/DMARC), physical/contact details as required by law, one-click unsubscribe.

## Campaign traffic plan (organic only; no paid unless D12)
| Source | Placement | URL (UTM) |
|---|---|---|
| Instagram bio | link field | `https://wecanwhen.app/?utm_source=instagram&utm_medium=organic_social&utm_campaign=prelaunch_wcw&utm_content=bio#waitlist` |
| TikTok bio | link field (if the account is eligible for a bio link) | `…utm_source=tiktok…utm_content=bio#waitlist` |
| Instagram stories | link sticker, Days 12 and 14 | `…utm_source=instagram…utm_content=story_dNN#waitlist` |
| Post captions | "link in bio" (no clickable links on IG/TT feed) | — |
| YouTube Shorts | description + pinned comment | `…utm_source=youtube…utm_content=<post-id>#waitlist` |
| Email signature, personal channels of the founder | text link | `…utm_source=founder&utm_medium=personal…` |

UTMs only on verified links. Note: a `#waitlist` fragment after the query is fine; the static site ignores UTMs unless analytics is added (see `10-tracking.md`).

## Technical handoff → developer (WCW-024a, proposed)
**Goal:** working, consented waitlist on the static Hostinger site without collecting more than needed.
- **Storage:** Supabase EU project `wecanwhen` (already set up per backlog), table `waitlist_signups(id uuid, email citext unique, segment text null, beta_interest bool, consent_text_version text, consent_at timestamptz, confirmed_at timestamptz null, confirm_token_hash text, source text null /* utm_source */, campaign text null, content text null, created_at, unsubscribed_at null)`.
- **RLS:** anon has **no** select/update/delete; inserts only via an Edge Function (not direct table insert), so tokens and rate limits stay server-side. Admin read only via service role / dashboard.
- **Edge Function `waitlist-join`:** validate email, honeypot field + per-IP rate limit, upsert without revealing whether the email already exists (always same response), create token, send E0. **`waitlist-confirm`:** verify token, set `confirmed_at`, send E1, redirect to `/waitlist/confirmed`. **`waitlist-unsubscribe`:** one-click.
- **Email provider:** needs a founder decision (D5) and a sending domain with SPF/DKIM/DMARC. No provider is connected today.
- **Front end:** static form posting to the function; works without JS fallback message; accessible labels; no third-party trackers.
- **Privacy:** short privacy notice page (purpose, retention e.g. delete unconfirmed after 30 days and all entries 12 months after launch unless converted, contact, rights). Founder/legal approval required.
- **Release guard:** no keys in the static bundle except the Supabase anon key (if used at all); `npm run lint && npm test && npm run build:release` pass.
- **Acceptance:** submit on real iPhone and Android → E0 arrives → confirm → E1 arrives → unsubscribe works → row shows correct consent version and UTM source; duplicate submits don't leak existence; 10 rapid submits are rate-limited.

## Launch checklist for the waitlist CTA switch
- [ ] WCW-024a acceptance passed (developer evidence in PR)
- [ ] Privacy notice and consent text approved (D5)
- [ ] You received E0 and E1 on your own phone
- [ ] Bio links updated on every platform (file 01, waitlist phase)
- [ ] Calendar "CTA once waitlist live" column activated from that day
- [ ] Tracker: start counting **confirmed** sign-ups only (unconfirmed ≠ sign-up)
