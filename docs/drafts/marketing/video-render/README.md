# Video and still renderer (WCW-046)

Turns the app's pictures (fictional demo data) into 9:16 video ads and a story card in brand v2 (Figtree, plum/lilac/lime, gradient glow). Every frame is drawn from a timeline, so a re-render looks the same.

**Draft tooling only.** Nothing here is part of the site build, and nothing it makes is approved for posting. It is not a campaign plan: the January campaign (company task T-116) uses no social media and was set aside on 2026-12-29. Posting and ad spend need the founder (Plamen).

## Run
Take the pictures first (the second line needs a local build in `out/`):
```
npm run build:release                              # from the repository root
docs/drafts/marketing/video-render/prep.sh && node docs/drafts/marketing/video-render/screens.mjs
```
Then, in this folder:
```
node render.cjs ft1 en 16 out/WCW-ft1-en.mp4       # video: id, lang (en|cs), seconds, output
node render.cjs ft1 en 16 out/check --frames 1,6,12  # a few PNG frames to check
node stills.cjs                                    # carousel 1-6 and 3 story cards into ./out
node carousels.cjs                                 # the carousel series A/B/C (18 slides) into ./out/carousels
```
Needs Node, Playwright's Chromium and ffmpeg (libx264). Output: H.264, 1080x1920, 30 fps, CRF 16, no audio (add a commercially cleared track in CapCut or the platform's library).

## Videos
| id | Length | Angle |
|---|---|---|
| ft1 | 16 s | Couples on opposite shifts (dark): pick, send, overlap, card |
| ft2 | 17 s | Friend groups: chat, pick, link, result |
| ft3 | 13 s | Explainer: pick, send, see |
| app1 | 15 s | Whole app |
| poll1 | 12.4 s | Poll |
| split1 | 12.4 s | Split a cost |
| chores1 | 12.3 s | Chores and shopping (cs too) |
| night1 | 12.4 s | Shift couples, dark (cs too) |

`lang=cs` uses Czech text and Czech app pictures; the carousels and stills are English. The Czech copy addresses people formally, the app informally: have a native speaker decide and proofread.

## Editing
- Copy lives in `ad.html` inside `VIDEOS.<id>` (`T('English','Czech')`). New reels use `seqVideo({theme, hook, cuts, cta, line2})`; each cut is `{img, cap, dur, zoom:[scale, x, y, delay], taps:[[t, x, y]]}`. Taps and zooms are x/y in the 780x1688 picture.
- `carousels.cjs` holds one template for every carousel; add a series to `SERIES`.
- Keep text in y 250-520 px (clear of the top 14% and bottom 35% platform UI).
- The pictures show the day they were taken and that day's demo data: take them again before a render, and check taps and zooms after the app's screens change.
- Claims: only what `RELEASE-STATUS.md` lists as live. Prices are in `src/lib/domain/priceLadder.ts`, free limits in `src/lib/domain/entitlements.ts`.

Font: Figtree (SIL Open Font License 1.1, `fonts/OFL-LICENSE.txt`; keep that file beside the fonts).
