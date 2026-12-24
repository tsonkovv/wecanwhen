---
name: wecanwhen-design
description: WeCanWhen's design rules for any UI work in this repo — a new screen, component, landing section, empty state, dialog or restyle. Use before writing or changing anything users see, so the result looks like WeCanWhen and not a generic AI app.
---

# WeCanWhen design

Generic AI UI (purple gradients, identical rounded cards, emoji headers, no point of view) is a defect here. The brand decides the look; you apply it.

## Before you build
1. Read `docs/founder-kit/BRAND-GUIDE.md` (tokens, navigation and screen specs; it wins over everything else) and `docs/brand/BRAND-V2.md` (mark, colour, type, icons, voice, photos).
2. Look at the screen next to the one you're changing in `src/` and match it. Consistency beats novelty.
3. Follow the Astryx workflow in `AGENTS.md`: start from `npx astryx build "<idea>"` / a template, read props with `npx astryx component <Name>`, style with props then tokens. No raw hex or px, no `<div>` layout, colours only through the theme.

## While you build
- One clear action per screen; the primary button says what happens ("Send invite"), not "Submit".
- Copy in the brand voice from BRAND-V2; every new string goes through i18n (`engineering/I18N.md`).
- Phone first: check 360 px width, thumb reach, and that nothing clips.
- A hidden gesture or shortcut ships with its tip (`engineering/TIPS.md`).
- Fictional data only in screenshots, fixtures and examples.

## Before you deliver
- Run `npx astryx doctor --built out` after `npm run build:release`; don't deliver if it fails.
- Today or Find time look different? Their pictures beside the sign-up card do too: `npm run build:release && node scripts/app-screens.mjs`, look at them, commit them.
- Compare against the brand guide: right tokens, type, icon set, voice. Name anything you couldn't match in the PR.
- `npm run e2e` when UI changed (CLAUDE.md workflow).
