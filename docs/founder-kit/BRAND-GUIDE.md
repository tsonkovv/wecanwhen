# WeCanWhen — brand, UI and launch design guide
Version 2.0 | 13 December 2026 | selected development direction, pending legal clearance

## Brand strategy
Name in prose: WeCanWhen. Display wordmark: wecanwhen. (the dot is decorative; omit it in domains, app metadata and spoken name). Pronunciation: we-can-when. Category: private shared-life planner for your people. Promise: **Make time for your people.** Supporting copy: Find the time. Make it happen. Campaign: Finally out of the group chat. Czech localized test copy: “Najděte si čas na společné chvíle.” Test comprehension and spelling in Czech and English; do not assume the unconventional grammar is universally clear. Never promise that a name alone makes a product viral.

## Logo system
A — **Overlap + check**, selected direction: two rounded tiles suggest two schedules; lime indicates confirmed overlap and a check signifies the plan is ready. `assets/icon.svg` is the canonical editable mark, `assets/logo-primary.svg` the horizontal lockup (live text, font fallback; outline the final licensed wordmark before formal brand production). B — Overlap-only: clean union of two shapes, more abstract. C — W signal: simple W with a lime accent, good at tiny sizes but less distinctive. Editable alternative SVGs are included. Use A in the PWA, website and invitation previews. Keep at least one quarter icon width clear around the mark; never stretch, add shadows, or render tiny wordmark text on the Home Screen icon. Use icon-only at small sizes, test 32px readability. PNG exports 180/192/512 and a maskable export supplied; verify crop on real devices. Logo registration and similarity clearance remain pending.

## Design tokens
| Role | Light | Dark |
|---|---|---|
| Canvas | #F7F8FC | #15182A |
| Surface | #FFFFFF | #22263E |
| Primary CTA | #252A62 | #AEBBFF |
| On CTA | #FFFFFF | #252A62 |
| Main text | #22263B | #F7F8FC |
| Secondary text | #59617F | #C1C7DD |
| Borders | #E0E4EF | #424960 |
| Shared / confirmed | #D6F68C | #D6F68C |
| Periwinkle accent | #AEBBFF | #AEBBFF |
| Social coral | #FFC2AD | #FFC2AD |
| Travel sky | #C6E5F8 | #C6E5F8 |
Use dark ink on pastel fills, semantic text/icon labels on all statuses, no color-only states. Body text must pass WCAG AA contrast; test all states rather than assuming palette compliance. Manrope headings, Inter UI, system fallbacks. 32/24/20/16/13px scale, 4/8px grid, 16–20px card corners, min 44px controls. Use compact cards, not an endless feed. Flat colors; reserve photography for event or travel covers when users provide images. Avoid unnecessary gradients, oversized title bars, decorative grids or noisy Pro badges. Follow system theme by default; manual setting per account/device. `assets/tokens.css` is the starting token file.

## Navigation and screen specifications
Fixed mobile destinations: Today, Calendar, central Add, Spaces, Budget (WCW-D136, founder 2026-12-24; was You). Profile and every setting open from the button at the top right of Today. Bottom nav honors browser/iOS safe areas and keyboard; on tablet/desktop switch to sidebar. Space selection is a visible context control on relevant pages; cross-space summaries include source labels. Context menus never replace primary actions. Each screen needs empty, loading, offline, error, permission denied and where relevant locked states. Use text labels and accessible controls; no fake buttons. All dates, balances and people in visuals are fictional.

| Screen | Content and interaction | Acceptance |
|---|---|---|
| Welcome + authentication | Logo, promise, use case, sign in/register or join invite | Preserve invite deep link through authentication; no forced paywall |
| Choose/create space | Couple, household, family, friends, travel, custom; personal auto-created | Clear privacy explanation; owner cap enforced server-side |
| Invite & install | Share link, pending state, optional iOS/Android installation guide | Guest participation works in browser; install not required |
| Today | Greeting, space switcher, shared-time hero, upcoming events, compact tasks/groceries, optional modules | Show unknown availability as unknown; meaningful compact empty states |
| Calendar | Week/month/day/list, source labels, member free/busy and shifts where authorized | Timezone/DST/overnight handling; overlap only with opt-in grants |
| Find time | Members, period, minimum duration, candidate overlaps, create poll or plan | Basic matching free; advanced shift/rest rules Pro; no unconsented event details |
| Spaces | Cards for Home, Friends, Family, Travel with member count and relevant quick actions | Private tenants; no content leakage across spaces |
| Friends | Upcoming meetup, poll preview, balances and activity | RSVP, date/venue/activity polls, guest links and scoped comments free |
| Poll / event | Options, votes, deadline, RSVP, event details, bring list, comments | Confirm event transactionally; invite token exposes only permitted details |
| Household shopping | Active items by store/category, quantity, add, completion/history | Basic core free, metadata collapsed by default |
| Tasks / notes / pets / orders / daily photo | Relevant modules, recurrence, assignment, history | Preserve original household functions and migrate data |
| Expenses | Entries, balances, equal/custom split, settlements, currency | Integer minor units, sum exact, no transfer of money; basic split free |
| Meal plan / pantry | Calendar meals, recipe/ingredient list, add missing items, stock and expiry | Pro contextual gate; read/export/delete on expiry |
| Travel | Itinerary, packing, reservations, budget, participants | Phase-gated; do not advertise unbuilt features |
| Memories | Daily photo, shared album, event memories | Access-controlled media; storage limits disclosed |
| Pro paywall | Selected space, benefits, actual monthly/annual total, eligibility, dismiss | One sponsor/one space; €4.99 monthly / €39.99 annual proposed; no misleading savings |
| Stripe checkout & billing | Hosted checkout, status/reconciliation, customer portal, cancel | Server-authoritative; no premium based on redirect alone |
| Budget | One space, one month at a time: what is left a day, months side by side, each line with its own months, spending by day, who paid what, the costs | Costs, their total and the balance free; budget and insights Pro per space (WCW-D76, WCW-D130); no debt words, no red scolding |
| Settings (button on Today) | Profile with your people around you, one row per group of settings (look, language, notifications, time, start screen, features, about you), help, export/delete, billing | Account and data controls distinct from billing cancellation |

## Viral loop and copy
A useful private plan is the distribution mechanism: create plan → share scoped web link → friends vote or RSVP without installation → invite them to create their own space after value. No public social feed, contacts scraping, fake urgency or forced signup before guest action. Preview cards must be permission-aware and intentionally shared; no private titles/locations in link metadata by default. Suggested scripts for original marketing (not factual testimonials): “We can when? Saturday. Finally.”; “The group chat said ‘sometime.’ We found a date.”; “Same day off. Actual plans.”; “Home, friends, weekends. One place.” Measure activated spaces and retention, not video views alone.

## Generated design boards
`design-board-01.png` and `design-board-02.png` are AI-generated visual explorations, not production screenshots. They use alternate W marks, different colors and slogans, approximate UI text, fictitious calendar dates and inconsistent plan/roadmap details (including unlimited spaces, different logo colors, and native restore wording). Those are not specifications. PRODUCT-CONTRACT.md and this guide govern implementation. Do not copy images into the functional UI as flattened screens. Build editable components and render/test actual screens.
