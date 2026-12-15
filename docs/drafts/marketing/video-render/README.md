# Video and still renderer (WCW-045)

Turns the real app screens (fictional demo data) into 9:16 video ads, 4:5 carousel slides and 9:16 story cards in brand v2 (Figtree, plum/lilac/lime, gradient glow). Deterministic: every frame is drawn from a timeline, so a re-render is identical.

**Draft tooling only.** Nothing here is part of the site build, and nothing it makes is approved for posting. Posting and ad spend need the founder (Plamen).

## Run
```
./prep.sh                                   # copy screens + brand files into ./assets
node render.cjs ft1 en 16 out/WCW-ft1-en.mp4  # video: id, lang (en|cs), seconds, output
node render.cjs ft1 en 16 out/check --frames 1,6,12   # a few PNG frames to check
node stills.cjs                             # carousel 1–6 and 3 story cards into ./out
node carousels.cjs                          # the consistent carousel series A/B/C (18 slides) into ./out/carousels
```
Needs Node, Playwright's Chromium and ffmpeg (libx264). Output: H.264, 1080×1920, 30 fps, CRF 16, no audio (add a commercially cleared track in CapCut or the platform's library).

## Videos
| id | Length | Angle | Story |
|---|---|---|---|
| ft1 | 16 s | Couples on opposite shifts (dark) | pick → send link → overlap (zoom) → share card → end card `wecanwhen.app/t` |
| ft2 | 17 s | Friend groups | drawn group chat ends in "soon" (struck through) → pick → link → result → end card |
| ft3 | 13 s | Explainer | 1 Pick, 2 Send, 3 See → end card |
| app1 | 15 s | Whole app | Today, Find time, poll, chores, split → end card `wecanwhen.app` |
| poll1 | 12.4 s | Friends | poll → closes → in the calendar |
| split1 | 12.4 s | Flatmates / friends | balances → settle up → dark |
| chores1 | 12.3 s | Households (cs too) | chores in turns → tick → shopping list |
| night1 | 12.4 s | Shift couples, dark (cs too) | Find time → past midnight → send a link |

New reels use `seqVideo({theme, hook, cuts, cta, line2})`: each cut is `{img, cap, dur, zoom:[scale, x, y, delay], taps:[[t, x, y]]}`. Zooms scroll the screenshot inside the phone so the phone never covers the captions.

## Carousel template
`carousels.cjs` holds one template for every carousel: plum cover, cream step slides (numbered badge, series kicker, title, body, phone at y 610 bleeding off the bottom), plum CTA slide; one accent per series. Add a series to `SERIES` to make a new carousel in the same style.

`ft1`, `ft2`, `ft3` have Czech text with `lang=cs` (the app UI stays English; have a native speaker proofread).

## Editing
- Copy lives in `ad.html` inside `VIDEOS.<id>` (`T('English','Czech')`). Timings are seconds on the timeline.
- `tap(ph).at(t, start, x, y)` draws a tap ripple; x/y are pixels in the 780×1688 screenshot.
- `phoneT(..., zoom:[{t, t2, s, x, y}])` zooms the phone toward a screenshot point between t and t2.
- Keep text in y 250–520 px (clear of the top 14% and bottom 35% platform UI).
- New screens: re-run `scripts/landing-screens.mjs`, then `./prep.sh`.

Font: Figtree (SIL Open Font License, `fonts/OFL-LICENSE.txt`).
