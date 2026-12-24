// Tab bar with expanding labels (WCW-104): on phones the tabs are icons and the one
// you are on opens into a pill with its name; the name fits whole at 320 px in every
// language, the others stay reachable by name, every target is at least 44 px, the
// bar keeps its place above the page during a page change, and the side bar on wide
// screens shows every name. The six tabs of a space (WCW-226) all show their names, in
// view at once in every language, and the highlight slides to the one you tap.
//   BASE_URL=http://localhost:3000 node e2e/tab-bar.cjs
const { chromium } = require('playwright');
const { quiet, WIDEST } = require('./quiet-guide.cjs');
const fs = require('fs');
const path = require('path');
// Every app language, so a new one is checked the day it lands.
const LANGS = ['en', ...fs.readdirSync(path.join(__dirname, '../src/lib/i18n/messages')).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort()];
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

async function open(b, lang, viewport) {
  const ctx = await quiet(b, { viewport, isMobile: viewport.width < 900, hasTouch: viewport.width < 900 });
  await ctx.addInitScript((lang) => { if (!localStorage.getItem('wcw-prefs')) localStorage.setItem('wcw-prefs', JSON.stringify({ language: lang })); }, lang);
  const p = await ctx.newPage();
  await p.goto(B + '/app');
  await p.getByRole('button', { name: /demo|демо|ukázkov|примерни/i }).click();
  await p.waitForSelector('.nav');
  return { ctx, p };
}

const measure = (p) => p.evaluate(() => {
  const tabs = [...document.querySelectorAll('.nav .tab')];
  const on = tabs.find((t) => t.getAttribute('aria-current') === 'page');
  const name = on.querySelector('.tab-label > span');
  const shown = tabs.filter((t) => t.querySelector('.tab-label > span').getBoundingClientRect().width > 1).length;
  const targets = [...tabs, document.querySelector('.nav .add')].map((e) => e.getBoundingClientRect()).map((r) => Math.min(r.width, r.height));
  const bar = document.querySelector('.nav').getBoundingClientRect();
  const last = document.querySelector('.nav li:last-child').getBoundingClientRect();
  return { name: name.textContent, whole: name.scrollWidth <= name.clientWidth, shown, smallest: Math.min(...targets), inside: last.right <= bar.right };
});

(async () => {
  const b = await chromium.launch(WIDEST);
  const errors = [];

  for (const lang of LANGS) {
    const { ctx, p } = await open(b, lang, { width: 320, height: 640 });
    p.on('pageerror', (e) => errors.push(e.message));
    for (let i = 0; i < 4; i++) {
      await p.locator('.nav .tab').nth(i).click();
      await p.waitForFunction((i) => document.querySelectorAll('.nav .tab')[i].getAttribute('aria-current') === 'page', i);
      await p.waitForTimeout(500);
      const m = await measure(p);
      ok(m.whole && m.shown === 1 && m.smallest >= 44 && m.inside, `${lang} 320 px: "${m.name}" shown whole, the others icons only, targets ≥ 44 px (${m.smallest})`);
    }
    if (lang === 'en') {
      // Folded names still name their links for screen readers and tests.
      const nav = p.getByRole('navigation', { name: 'Main' });
      for (const n of ['Today', 'Calendar', 'Spaces', 'Budget']) ok(await nav.getByRole('link', { name: n }).count() === 1, `link "${n}" keeps its name`);
      // During a page change the bar is its own layer, kept above the page.
      if (await p.evaluate(() => typeof document.startViewTransition === 'function')) {
        await p.evaluate(() => { window.__vt = new Set(); const t = setInterval(() => document.getAnimations().forEach((a) => a.effect?.pseudoElement && window.__vt.add(a.effect.pseudoElement)), 10); setTimeout(() => clearInterval(t), 800); });
        await nav.getByRole('link', { name: 'Today' }).click();
        await p.waitForTimeout(900);
        const seen = await p.evaluate(() => [...window.__vt].join(' '));
        ok(/view-transition-new\(page-/.test(seen) && !/view-transition-old\(tab-bar\)/.test(seen), 'page cross-fades under a live bar (no ghost of the old bar)');
      }
    }
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/tab-bar-${lang}.png` });
    await ctx.close();
  }

  // Space page tabs (WCW-109, WCW-226): all six in view, each with its name, nothing to scroll to, in every language.
  for (const lang of LANGS) for (const width of [390, 375, 320]) {
    const { ctx, p } = await open(b, lang, { width, height: 760 });
    const home = await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).spaces.find((s) => s.members.length > 1).id);
    await p.goto(`${B}/app/space?id=${home}`);
    const tabs = p.locator('main .space-tabs .astryx-tab');
    await tabs.nth(5).waitFor();
    await p.waitForTimeout(400);
    const fit = () => p.evaluate(() => {
      const all = [...document.querySelectorAll('main .space-tabs .astryx-tab')];
      const boxes = all.map((t) => t.getBoundingClientRect());
      const names = all.map((t) => t.querySelector(':scope > :nth-child(3) > span:not([aria-hidden])'));
      return {
        n: all.length, size: Math.min(...boxes.map((r) => Math.min(r.width, r.height))),
        inside: boxes.every((r) => r.left >= 0 && r.right <= innerWidth), over: ((row) => row.scrollWidth - row.clientWidth)(all[0].parentElement), apart: boxes.every((r, i) => !i || r.left >= boxes[i - 1].right - 0.5),
        cut: names.filter((x) => !x || x.getBoundingClientRect().width < 2 || x.scrollWidth > x.clientWidth + 1).length,
        room: Math.min(...names.map((x, i) => boxes[i].width - x.getBoundingClientRect().width)),
        page: document.documentElement.scrollWidth <= innerWidth,
      };
    });
    const m = await fit();
    ok(m.n === 6 && m.inside && m.over <= 0 && m.apart && !m.cut && m.room >= 0 && m.size >= 44 && m.page, `${lang} ${width} px: six space tabs in view with whole names, targets ≥ 44 px ${JSON.stringify(m)}`);
    if (lang === 'en') {
      ok(await p.getByRole('button', { name: /^Tasks/ }).count() === 1, 'a space tab is found by its name');
      // The highlight slides from the tab you were on to the one you tap, and then rests as that tab's own.
      await tabs.nth(3).click();
      await p.waitForTimeout(80);
      ok(await p.locator('.space-tabs[data-sliding]').count() === 1, `${width} px: the highlight slides to the tab you tap`);
      await p.waitForTimeout(500);
      ok(await p.locator('.space-tabs[data-sliding]').count() === 0 && await tabs.nth(3).getAttribute('data-selected') !== null, `${width} px: and rests on it`);
      await p.emulateMedia({ reducedMotion: 'reduce' });
      await tabs.nth(0).click();
      await p.waitForTimeout(80);
      ok(await p.locator('.space-tabs[data-sliding]').count() === 0 && await tabs.nth(0).getAttribute('data-selected') !== null, `${width} px: with less motion it is simply there`);
    }
    await ctx.close();
  }

  // Reduced motion: the bar switches at once.
  {
    const { ctx, p } = await open(b, 'en', { width: 390, height: 760 });
    await p.emulateMedia({ reducedMotion: 'reduce' });
    await p.locator('.nav .tab').nth(1).click();
    await p.waitForFunction(() => document.querySelectorAll('.nav .tab')[1].getAttribute('aria-current') === 'page');
    // "At once" = whole well inside 150 ms; the animated pill takes 310 ms (--duration-medium-min). A fixed
    // 40 ms wait failed about half the time on a fresh route render (label still being laid out), so
    // poll for up to 150 ms instead.
    const t0 = Date.now();
    await p.waitForFunction(() => { const s = document.querySelectorAll('.nav .tab')[1].querySelector('.tab-label > span'); return s.scrollWidth <= s.clientWidth && s.clientWidth > 1; }, null, { timeout: 150, polling: 'raf' }).catch(() => {});
    const m = await measure(p);
    ok(m.name === 'Calendar' && m.whole && m.shown === 1, `reduced motion: the pill opens at once (${Date.now() - t0} ms) ${JSON.stringify(m)}`);
    await ctx.close();
  }

  // Wide screens: the side bar shows every name.
  {
    const { ctx, p } = await open(b, 'pl', { width: 1100, height: 800 });
    const m = await measure(p);
    ok(m.shown === 4 && m.whole, 'side bar shows all four names');
    await ctx.close();
  }

  ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
