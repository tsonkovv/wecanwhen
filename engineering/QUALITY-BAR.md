# Quality bar for every agent

One page. Every agent in `.claude/agents/` works to it. It exists because the same misses kept coming back after green CI (brain `07-Lessons/Lessons.md`, L-007 and L-008).

## The loop
1. **Build** by the owning expert (engineering, database, payments, ui, marketing, seo).
2. **Break** by `qa`, who did not build it. Add `security` when the change touches access rules, sign-in, invites, personal data, payments, secrets or headers.
3. **Fix** by the builder. Only the failed points, then back to the same reviewer.
4. **Founder** approves merge, release, live database changes, money and anything public.

A change that fails review twice goes back to `product` or the founder: the spec is the problem, not the code.

## Evidence, not claims
Each acceptance criterion gets one line: what was run or looked at, and what came back. Use exactly these words:
- **Verified**: you ran it or saw it in this session. Give the command, screenshot or file and line.
- **Reasoned**: follows from the code, not run.
- **Not checked**: say why, and who can.

Green CI is **Verified** for what CI covers and nothing else. It runs Chromium only, with Supabase and Stripe faked. It is never evidence about a real iPhone, the live database or a real payment.

## Severity
- **Blocker**: data loss or leak, wrong money, wrong free time, sign-in or payment broken, a promise to users that is false.
- **Major**: a main path is confusing or broken in one theme, language or screen size.
- **Minor**: everything else. At most five; drop the rest.

## Verdict (reviewers)
`PASS`, `PASS WITH RISKS` or `FAIL`, then blockers, majors, minors, what was not checked. Each finding has the file and line or screen, the steps, what happened, what should happen. No finding without a way to see it. If nothing is wrong, say so; do not pad.

## Facts
`RELEASE-STATUS.md` goes stale within hours. Before writing that something is live, read `https://wecanwhen.app/version.json` or the live migration list. If you cannot, write "on main, live state not checked". When two documents disagree, the newer decision in `operations/DECISIONS.md` wins; name the conflict in your result.
