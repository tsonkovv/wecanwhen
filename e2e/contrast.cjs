// Text contrast guard (QA-01, issue #15): every visible text on the landing
// page, privacy and terms, and every planner screen (demo data) must meet WCAG AA, 4.5:1, or 3:1
// for large text, in light, system dark and the in-app Dark setting, and with
// every accent colour from Settings in light and dark.
// Disabled controls are exempt (WCAG 1.4.3); text over images or gradients
// can't be measured here and is skipped.
//   BASE_URL=http://localhost:3000 node e2e/contrast.cjs
// PRO_PREVIEW=1 (scripts/e2e-pro.mjs): the two screens Pro changes most instead, Today and Budget.
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const PRO = process.env.PRO_PREVIEW === '1';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const PAGES = ['/', '/privacy', '/terms', '/shifts', '/guides/one-of-you-works-nights', '/cs/navody/kratky-a-dlouhy-tyden-kdy-mate-oba-volno', '/promise', '/t', '/app', '/app/calendar', '/app/find-time', '/app/add', '/app/spaces', '/app/budget', '/app/reminders', '/app/you', '/app/settings', '/app/pro', '/app/install', '/app/join'];

// Runs in the page: lists text below AA contrast.
function lowContrast() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (top, bot) => top.slice(0, 3).map((v, i) => v * top[3] + bot[i] * (1 - top[3])).concat(1);
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
  const bad = []; const seen = new Set();
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const el = walk.currentNode.parentElement; const text = walk.currentNode.textContent.trim();
    if (!text || seen.has(el)) continue; seen.add(el);
    const box = el.getBoundingClientRect(); if (!box.width || !box.height) continue;
    if (el.closest('[aria-hidden="true"], :disabled, [aria-disabled="true"], .sr-only')) continue;
    const s = getComputedStyle(el);
    if (s.visibility !== 'visible' || s.color === 'rgba(0, 0, 0, 0)' || s.webkitTextFillColor === 'rgba(0, 0, 0, 0)') continue;
    const layers = []; let opacity = 1; let image = false;
    for (let e = el; e; e = e.parentElement) {
      const es = getComputedStyle(e); opacity *= +es.opacity;
      if (es.backgroundImage !== 'none') { image = true; break; }
      const c = rgba(es.backgroundColor); if (c[3] > 0) { layers.push(c); if (c[3] === 1) break; }
    }
    if (image || opacity === 0) continue;
    const bg = layers.reverse().reduce((b, l) => over(l, b), [255, 255, 255, 1]);
    const fg = rgba(s.color); fg[3] *= opacity;
    const size = parseFloat(s.fontSize); const large = size >= 24 || (size >= 18.66 && +s.fontWeight >= 700);
    const r = ratio(over(fg, bg), bg);
    if (r < (large ? 3 : 4.5)) bad.push(`${r.toFixed(2)}:1 "${text.slice(0, 40)}" (${s.color} on rgb(${bg.slice(0, 3).map(Math.round)}))`);
  }
  return bad;
}

// Costs from small to big, a day each, so every shade of Budget's calendar is on the page.
function manyCosts() {
  const s = JSON.parse(localStorage.getItem('wcw-data-v1')); const home = s.spaces.find((x) => x.kind === 'household'); const now = new Date();
  const day = (n) => { const d = new Date(now.getFullYear(), now.getMonth(), Math.max(1, now.getDate() - n)); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  [900, 6000, 14000, 26000, 41000].forEach((n, i) => s.expenses.push({ id: `c${i}`, spaceId: home.id, title: 'Groceries', paidBy: 'me', currency: 'EUR', totalMinor: n, shares: [{ memberId: 'me', amountMinor: n / 2 }, { memberId: 'demo-jamie', amountMinor: n / 2 }], date: day(i) }));
  localStorage.setItem('wcw-data-v1', JSON.stringify(s));
}

// A page's own styles can arrive a moment after its words, and even with less motion a new colour
// takes a millisecond to get there: read the colours once nothing moves any more.
const settled = (p) => p.evaluate(async () => {
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  await frame(); await frame();
  await Promise.allSettled(document.getAnimations().filter((a) => a.playState === 'running' && a.effect.getComputedTiming().endTime < 2000).map((a) => a.finished));
});

async function check(b, label, colorScheme, setting, accent, only, look) {
  const p = await (await quiet(b, { ...devices['iPhone 13'], colorScheme, reducedMotion: 'reduce' })).newPage();
  await p.goto(B + '/app');
  if (setting) await p.evaluate((t) => localStorage.setItem('wcw-theme', t), setting);
  if (accent || look) await p.evaluate(([a, l]) => localStorage.setItem('wcw-prefs', JSON.stringify({ ...(a && { accent: a }), ...(l && { look: l }) })), [accent, look]);
  await p.getByRole('button', { name: /demo data/i }).click();
  await p.waitForSelector('.nav');
  if (PRO) await p.evaluate(manyCosts);
  const pages = [...(only || PAGES)];
  for (let i = 0; i < pages.length; i++) {
    await p.goto(B + pages[i], { waitUntil: 'networkidle' });
    await p.waitForTimeout(600);
    if (pages[i] === '/app/spaces') pages.push(...new Set(await p.$$eval('a[href*="space?id="]', (as) => as.map((a) => a.getAttribute('href')))));
    await settled(p);
    const bad = await p.evaluate(lowContrast);
    ok(bad.length === 0, `${label} ${pages[i].replace(/\?id=.*/, '?id=…')}: text meets AA contrast${bad.length ? '\n    ' + bad.join('\n    ') : ''}`);
  }
  await p.context().close();
}

(async () => {
  const b = await chromium.launch();
  if (PRO) {
    for (const mode of ['light', 'dark']) await check(b, `Pro ${mode}`, mode, null, null, ['/app', '/app/budget']);
    for (const a of ['ocean', 'forest', 'coral', 'rose', 'graphite']) for (const mode of ['light', 'dark']) await check(b, `Pro ${a} ${mode}`, mode, null, a, ['/app/budget']);
    for (const l of ['dusk', 'meadow', 'sky', 'sand']) for (const mode of ['light', 'dark']) await check(b, `Pro ${l} style ${mode}`, mode, null, null, ['/app/budget'], l);
    await b.close();
    return;
  }
  await check(b, 'light', 'light');
  await check(b, 'system dark', 'dark');
  await check(b, 'Dark setting', 'light', 'dark');
  // Accent colours from Settings (WCW-035): the screens that use the accent most.
  for (const a of ['ocean', 'forest', 'coral', 'rose', 'graphite']) {
    for (const mode of ['light', 'dark']) await check(b, `${a} ${mode}`, mode, null, a, ['/app', '/app/settings', '/app/calendar', '/app/spaces', '/app/budget']);
  }
  // Styles from Settings (WCW-076): page tint and pattern, light and dark.
  for (const l of ['dusk', 'meadow', 'sky', 'sand']) {
    for (const mode of ['light', 'dark']) await check(b, `${l} style ${mode}`, mode, null, null, ['/app', '/app/settings', '/app/calendar', '/app/spaces', '/app/find-time'], l);
  }
  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
