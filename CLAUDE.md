# WeCanWhen — agent operating guide (Claude, ChatGPT and any coding agent)

**Find time. Make plans. Do life together.** Private shared-life planner for couples, households, friends, families and trips. PWA-first. Brand v2: `docs/brand/BRAND-V2.md`.

## Read first, in this order
1. `RELEASE-STATUS.md`: what is actually built, tested, mocked and blocked.
2. `operations/BACKLOG.md`: the single working backlog (WCW-IDs).
3. `operations/DECISIONS.md`: the single decision log.
4. `docs/founder-kit/PRODUCT-CONTRACT.md` and `docs/founder-kit/BRAND-GUIDE.md`: these govern product, pricing hypotheses, privacy and design. They win over everything else, including design boards.
5. `docs/architecture/`: ADR-001…ADR-005.
6. `product/ACCEPTANCE.md`: release gates.

## Founder authority (never bypass)
The founder approves production deploys, billing activation, spending/purchases, destructive or data migrations, public messaging, and any change to pricing, plan caps, privacy or scope (record a decision first). No secrets in the repo, issues or PRs. No real customer or household data anywhere in this repo: fictional data only.

## Branches
- `main`: complete development workspace (code + internal docs). Protected; changes arrive by pull request.
- `feat/<wcw-id>-<topic>`, `fix/…`, `docs/…`: implementation branches → PR to `main`.
- `release`: **generated, public website files only** (static export of `main`). Never edit or merge into it by hand; it is written only by the *Release* GitHub Action, which only the founder (repository owner) can start. Hostinger serves `release` at https://wecanwhen.app.

## Workflow for every task
1. Pick or open a GitHub issue tied to a backlog ID; say in it who is working on it (Claude / ChatGPT) to avoid collisions.
2. Branch from latest `main`. Keep PRs small and single-purpose.
3. Run before proposing: `npm run lint && npm test && npm run build:release` (and the e2e flow if UI changed, see README).
4. Update `RELEASE-STATUS.md`, `operations/BACKLOG.md` and, if a choice was made, `operations/DECISIONS.md` in the same PR.
5. In the PR, separate *built and tested* / *mocked* / *blocked* and list founder decisions needed. Never claim results you did not observe.
6. Review the other agent's PRs when asked; comment, don't force-push others' branches.

## Never on the public website
`release` must contain only the built site. `scripts/check-release.mjs` blocks docs, source, maps, env files and secret-looking strings; CI runs it on every PR. Don't weaken it without a decision record.

## Tech facts
Next.js 16 App Router, TypeScript, static export (`output: "export"`) served by Apache on Hostinger (`public/.htaccess` holds headers and clean URLs). Local-first data (`src/lib/store.ts`, localStorage) until the Supabase backend (EU project `wecanwhen`, Frankfurt) lands. Domain logic in `src/lib/domain` has no framework imports. Read `node_modules/next/dist/docs/` before writing Next.js code; this version differs from older training data.

<!-- ASTRYX:START -->
Astryx v0.7.24 · 178 components
CLI: run every command as `npx astryx <cmd>` (shown below as `astryx ...`).

SETUP (once, in app entry e.g. main.tsx) — without these, components render unstyled:
  import "@astryxdesign/core/reset.css";
  import "@astryxdesign/core/astryx.css";

WORKFLOW — start every page from a template, never from scratch:
1. `astryx build "<idea>"` — names the template to scaffold from and the parts it lacks.
2. `astryx template <name> <path>` — scaffold it; keep its frame, gap and padding; replace the content.
3. `astryx component <Name>` to read props before using one; `astryx template <Block>` prints a block example to read for a part it lacks. Astryx names differ from other libraries: buttons, badges, tokens and tabs take their text in `label` (Text, Heading and Link take children), booleans start with `is` or `has` (`isOpen`, `isDisabled`), and every input takes `value` and `onChange`.
Changing an existing page? Keep it: skip step 2 and add components inside its sections; read a block example when it helps.
Before you deliver a build, run `astryx doctor --built <dir>`; don't deliver it if it fails.
When asked to share a page as one file, run `astryx experimental export <page.tsx>`: the file opens anywhere and its controls work; `--reverse` gets the source back.

RULES:
- No <div> — components handle all layout and spacing.
- Read `astryx docs layout` before changing a template's frame.
- Dense data = rows (Table, List/Item), not Card-wrapped lists. Badge = counts only.
- Style with component props first, then tokens (var(--color-*|--spacing-*|--radius-*)). No raw hex/px. No StyleX/Tailwind compiler here — don't use xstyle/utility classes directly. Some templates use StyleX and need a compiler plugin; see `astryx docs styling-overview`.
- Palettes and custom colors go through the theme, never :root overrides; so does a denser or roomier app, never gap and padding changes page by page. A change to one kind of part (the sidebar, its selected item, the gaps in a form) is a theme change too, not props on one page. Run `astryx theme add <slug>` to import; in code, extend an imported theme to customize it; `theme eject <slug>` only forks source. See `astryx docs theme`.
- SELF-CHECK: re-read the file; replace any raw <div>/<span>, imported .css/@apply, or hardcoded #hex/px with the component or a token.

`astryx help` lists every command. Key ones beyond the workflow:
  search "<query>"   find any component / hook / doc / template
  discover <words>   integrations you could add
  docs <topic>       getting-started, principles, tokens, theme … (`astryx docs` lists all)
  docs cli           commands and API reference
  docs authoring     build an integration package, and every field it holds
  upgrade --from <old version> --apply   run after a dependency bump
To remove this block, run `astryx init --remove-agents`, which removes it from the agent files at the project root and in the folder you run it in; from any other file it leaves, delete everything from ASTRYX:START to ASTRYX:END.
<!-- ASTRYX:END -->
