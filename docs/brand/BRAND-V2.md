# WeCanWhen brand v2 (2026-12-13, founder design board)
Source board: `design-board-v2.webp`. Decision WCW-D21. It supersedes the overlapping-tile mark and indigo palette in `docs/founder-kit/BRAND-GUIDE.md`. Layout, accessibility and voice rules in that guide still apply. Trademark and logo clearance are still pending.

## Mark and icons (`public/brand/`)
- `mark.svg`: a lowercase "w" drawn as one rounded stroke with the brand gradient, and two dots above it (two people). Use on light backgrounds.
- `icon.svg` / `icon-1024.png`: the app icon, mark on deep plum `#3F2766`. `icon-maskable.svg` is full bleed with a safe zone, for Android and iOS.
- Variants: `icon-white.svg` (lilac mark), `icon-coral.svg` (white mark), `icon-lime.svg` (plum mark).
- `logo-lockup.svg`: mark + "WeCanWhen" wordmark.
- PNGs in `public/icons/` are rendered from these SVGs. Re-render after any change to the mark.
- Clear space: at least the dot diameter on all sides. Below 24 px use the icon, not the lockup.

## Colour
| Role | Light | Dark |
|---|---|---|
| Canvas | #FFF7F3 | #1A1225 |
| Surface | #FFFFFF | #261B36 |
| Ink / headings | #2E1649 | #FBF7FF |
| Primary button | #3F2766 (plum) | #C9A7F2 |
| Action (vote, add) | #7C5CEB (violet) | #A98BF7 |
| Lilac | #C9A7F2 (soft #F1E8FC) | |
| Coral | #FF9F7F (soft #FFE6DC) | |
| Cream | #FDEDC5 | |
| Lime: confirmed shared time | #E6F29A (soft #F2F8C9) | |
| Sky: travel | #ADE4FB (soft #E1F3FC) | |
| Gradient | #A98BF7 → #E59BE0 → #FFB38C | |
Status is never shown by colour alone; always add a label or icon.

## Type
- Headings: Satoshi per the board. Until the Satoshi font files are added, the site uses **Figtree** (OFL). It has the same geometric feel and cleaner punctuation than Plus Jakarta Sans, which put a visible gap before the periods in "Find time. Make plans.".
- UI text: Inter.

## Icons
One line-icon set, `src/components/Icon.tsx`: a 24 px grid, 1.75 px stroke, round caps, `currentColor`. **No emoji in the interface**: they render differently on every device. Icons sit in 40–52 px tinted squares (lilac/lime/coral/sky soft) with plum strokes.

## Voice
Tagline: "Find time. Make plans. Do life together." Campaign line: "Finally out of the group chat."

## Website (WCW-D135)
Everything outside the app wears the app's look: the same four glows behind the page and glass cards on top. What the pages share lives in `src/app/site.css` (class `.site`); the home page's own parts in `src/app/landing.css`, its motion in `src/app/motion.css`.
- Pictures are the app's own cards, drawn from the page's words (`src/components/landing/AppCards.tsx`), never screenshots: right in every language and in dark. Fictional people only.
- Lime is only ever time you share. One main button per screen.
- A drawing plays once, when you reach it, and always ends finished (`playOnce.ts`).
- Check a change with `e2e/site-look.cjs`: it looks for words on top of words, over the edge of a card or hidden behind one, at 320 to 1280 px in five languages. Leave long words room to spare: until the page's fonts arrive, a wider stand-in shows.
- One column up to 1040 px, two from there.

## Photos
Put licensed photos in `public/images/`: `hero.jpg`, `couples.jpg`, `households.jpg`, `friends.jpg`, `travel.jpg`. Landscape, at least 1600 px wide for the hero and 600 px for the cards, under 400 KB each. Until a photo is added, the brand gradient shows. No identifiable private people without consent.
