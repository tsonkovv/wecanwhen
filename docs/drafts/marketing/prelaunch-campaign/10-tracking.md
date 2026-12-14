# 10 · Simple performance tracking system

**Status: Draft · no data exists yet.** There are no published posts, followers, sign-ups or metrics; nothing in this pack predicts any. Targets are set only after a 2-week baseline (METRICS.md).

## The tool
`assets/WCW-024-tracker.xlsx` (opens in Excel, Numbers, Google Sheets; formulas checked in LibreOffice with sample data, then shipped empty):

| Sheet | What you do | What it gives you |
|---|---|---|
| How to use | Read once | Rules below |
| Post log | Pre-filled with all 19 calendar posts × TikTok/Instagram × two pulls (72 h and 7 days). Type metrics into lilac cells from each app's insights. | Shares/reach, saves/reach, follows/reach, relevant-comments/reach (lime, automatic) |
| Weekly summary | Type the best/worst post, learning and next experiment | Totals and rates per platform per week, from 7-day pulls |
| Funnel | Weekly: followers, link clicks, confirmed waitlist sign-ups, beta units | Click → confirmed sign-up rate |
| Hook tests | Nothing (fills itself from the Post log) + write the read-out | V01 A vs B and V02 A vs B side by side per platform |
| UTM builder | Change source/content | Ready-to-paste tagged links |
| Definitions | — | What each metric means and where to find it |

`render/build-tracker.py` regenerates the empty file if you ever need a clean copy.

## 10-minute routine
- **72 h after each post:** open the post's insights, fill the "72h" row. **7 days after:** fill the "7d" row.
- **Every Day 7 / Day 14:** fill the Funnel row, read Weekly summary and Hook tests, write 2 lines of learning, pick the next experiment.
- **Comment themes:** a few anonymous words per post ("rotating shifts", "wants Android"). No names or handles.

## What counts as success (in order)
1. **Confirmed waitlist sign-ups** (once live) and, later, **activated spaces** (2 members, meaningful action, 7 days): the outcomes that matter.
2. **Shares/reach** and **relevant comments/reach**: the leading signals that the problem is recognised and that people bring their person.
3. **Saves/reach, follows/reach:** intent.
4. Views: context only.

## The two experiments (approve in D10)
| Test | Variable (only this changes) | Fixed | Primary metric | Hypothesis (untested) |
|---|---|---|---|---|
| H1 · V01 | Hook A `The group chat said "soon". Again.` vs B `Five friends. Twelve messages. Still no date.` | Body, length, audio, caption, CTA, platform, weekday (Day 4 vs Day 11) | Shares/reach at 72 h | A specific, recognisable phrase ("soon") earns more shares than a numeric setup |
| H2 · V02 | Hook A `POV: you work nights. They work days.` vs B `We live together. We haven't seen each other awake since Tuesday.` | Same as above (Day 5 vs Day 12) | Relevant comments + shares per reach at 72 h | The emotional line (B) attracts more shift-worker comments than the POV format |

Read-out rule: compare within a platform only. A difference is "directional" unless it repeats on both platforms *and* in a later re-test. Note anything unusual (a post picked up by a big account, a holiday).

## Weekly report template (send to founder/CEO)
```
Week N (dates) · WeCanWhen social
Published (verified): [n] posts · TikTok [ids] · Instagram [ids]
Reach (7d pulls): TikTok [x] · Instagram [y] (platform definitions)
Best: [post] — shares/reach [x%] — why we think so: [..] (uncertain)
Worst: [post] — [..]
Comment themes: [3 anonymous themes]
Funnel: link clicks [x] · confirmed sign-ups [y or "waitlist not live"]
Hook test: [A vs B, directional result or "not yet run"]
Next week: [2 changes] · Experiment: [1]
Blockers / requests: CEO [..] · Developer [..] · Founder decisions [..]
```

## Web analytics (optional, founder decision)
The static site currently has no analytics, so landing visits can't be counted. If wanted: a cookieless, privacy-friendly tool (decision + privacy-notice update needed), counting only page views and UTM sources, never personal data. Until then: platform link clicks + confirmed sign-ups with their stored `utm_source`.
