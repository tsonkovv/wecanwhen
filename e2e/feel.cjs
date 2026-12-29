// How things move from one place to another (WCW-255): what you tick flies into the basket, the pill
// under a row stretches on its way, a copied link says so in its own button; and the same with less motion.
// Watched from inside the page as it happens, never by counting drawn frames.
//   BASE_URL=http://localhost:3000 node e2e/feel.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

async function start(b, { prefs, ...extra } = {}) {
  const p = await (await quiet(b, { ...devices['iPhone 13'], ...extra })).newPage();
  if (prefs) await p.addInitScript((x) => { if (!localStorage.getItem('wcw-prefs')) localStorage.setItem('wcw-prefs', x); }, JSON.stringify(prefs));
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(B + '/app');
  await p.getByRole('button', { name: /demo data/i }).click();
  await p.waitForSelector('.nav');
  await p.waitForTimeout(700);
  // Notes what flies, the moment it sets off and the moment it is there.
  await p.evaluate(() => {
    window.__flights = [];
    const heading = () => [...document.querySelectorAll('main h2')].map((h) => h.textContent).find((t) => /basket/.test(t)) ?? '';
    const names = (name) => [...document.querySelectorAll('main .strike')].filter((e) => e.textContent === name && getComputedStyle(e).visibility === 'visible').length;
    new MutationObserver((all) => {
      for (const m of all) {
        for (const e of m.addedNodes) if (e.classList?.contains('slip')) queueMicrotask(() => window.__flights.push({ name: e.textContent, says: e.getAttribute('aria-hidden') !== 'true', standing: names(e.textContent) }));
        for (const e of m.removedNodes) if (e.classList?.contains('slip')) { const f = window.__flights.find((x) => x.name === e.textContent && !x.landed); f.landed = true; f.after = names(f.name); }
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
    window.__slides = [];
    const was = Element.prototype.animate;
    Element.prototype.animate = function (k, o) { if (this.classList.contains('slide-pill')) window.__slides.push(k); return was.call(this, k, o); };
    window.__heading = heading;
  });
  return { p, errors };
}
const nav = (p, name) => p.getByRole('navigation', { name: 'Main' }).getByRole('link', { name });
const flights = (p) => p.evaluate(() => window.__flights.splice(0));
const open = (p) => p.getByRole('tabpanel').getByRole('checkbox', { checked: false });
const heading = (p, n) => p.getByRole('heading', { name: `In the basket · ${n}`, exact: true });
const settled = (p) => p.waitForFunction(() => !document.querySelector('.slip'), null, { timeout: 4000 });

async function list(p) {
  await nav(p, 'Spaces').click(); await p.waitForURL(/spaces/); await p.waitForTimeout(400);
  await p.getByRole('link', { name: /2 people/ }).first().click(); await p.waitForURL(/space\?id/);
  await open(p).first().waitFor(); await p.waitForTimeout(700);
}

/** `small`: a phone so small that only the count over the basket is in view, not the new row. */
async function basket(p, small) {
  await list(p);
  await p.evaluate(() => window.scrollTo(0, 230)); await p.waitForTimeout(300);
  const before = await open(p).count();
  await open(p).first().tap();
  await p.waitForFunction(() => window.__flights.length === 1, null, { timeout: 4000 });
  await settled(p);
  const [one] = await flights(p);
  ok(one.landed && !one.says, `“${one.name}” flies into the basket, for the eye only`);
  ok(one.standing === (small ? 1 : 0) && one.after === 1, small ? 'with its new row out of sight it goes to the count' : 'its name is in one place at a time: in the air, then in its new row');
  await heading(p, 1).waitFor({ timeout: 2000 });
  // Two in a row leave together; the count goes up as each one lands and ends on the real number.
  await open(p).first().tap(); await p.waitForTimeout(150); await open(p).first().tap();
  await p.waitForFunction(() => window.__flights.length === 2, null, { timeout: 4000 });
  await settled(p);
  const two = await flights(p);
  ok(two.every((f) => f.landed && f.after === 1), `${two.map((f) => f.name).join(' and ')} follow one after the other`);
  await heading(p, 3).waitFor({ timeout: 2000 });
  ok(await open(p).count() === before - 3, 'and the count over the basket is right');
  // Taken back out while it is still on its way: nothing is left hanging in the air or without its name.
  await p.evaluate(() => {
    new MutationObserver((all, o) => { if (all.some((m) => [...m.addedNodes].some((e) => e.classList?.contains('slip')))) { o.disconnect(); setTimeout(() => { const name = document.querySelector('.slip').textContent; [...document.querySelectorAll('main [data-hold-key]')].filter((r) => r.querySelector('.strike')?.textContent === name).at(-1).querySelector('input').click(); }, 120); } }).observe(document.documentElement, { childList: true, subtree: true });
  });
  const name = await open(p).first().evaluate((e) => e.closest('[data-hold-key]').querySelector('.strike').textContent);
  await open(p).first().tap();
  await p.waitForFunction(() => window.__flights.length === 1, null, { timeout: 4000 });
  await p.waitForTimeout(1600);
  await flights(p);
  ok(await p.locator('.slip').count() === 0 && await p.locator('main .strike', { hasText: name }).filter({ visible: true }).count() === 1 && await heading(p, 3).count() === 1, `“${name}” taken back out in mid-air is on the list again, with its name`);
}

async function unseen(p) {
  await list(p);
  await open(p).first().tap();
  await heading(p, 1).waitFor({ state: 'attached', timeout: 3000 });
  await p.waitForTimeout(400);
  ok((await flights(p)).length === 0, 'with the basket further down the page nothing flies anywhere');
}

async function pill(p) {
  await p.evaluate(() => window.__slides.splice(0));
  const middle = (steps) => ({ wide: Math.max(...steps.map((s) => parseFloat(s.width))), flat: Math.min(...steps.map((s) => Number(/scaleY\(([\d.]+)\)/.exec(s.transform)[1]))), from: parseFloat(steps[0].width), to: parseFloat(steps.at(-1).width), end: Number(/scaleY\(([\d.]+)\)/.exec(steps.at(-1).transform)[1]) });
  await p.locator('.space-tabs .astryx-tab', { hasText: 'People' }).tap();
  await p.waitForFunction(() => window.__slides.length > 0, null, { timeout: 3000 });
  const m = middle((await p.evaluate(() => window.__slides)).at(-1));
  ok(m.wide > Math.max(m.from, m.to) + 8 && m.flat < 1 && m.flat > 0.85 && m.end === 1, `the pill stretches on its way (${Math.round(m.from)} → ${Math.round(m.wide)} → ${Math.round(m.to)} px) and is itself again when it is there`);
  await p.waitForFunction(() => !document.querySelector('[data-sliding]'), null, { timeout: 2000 });
}

async function calm(p, how) {
  await list(p);
  await p.evaluate(() => window.__slides.splice(0));
  await open(p).first().tap();
  await heading(p, 1).waitFor({ timeout: 3000 });
  await p.waitForTimeout(300);
  ok((await flights(p)).length === 0 && await p.locator('main .strike[data-on]').filter({ visible: true }).count() >= 1, `${how}: into the basket at once, nothing flies`);
  await p.locator('.space-tabs .astryx-tab', { hasText: 'People' }).tap(); await p.waitForTimeout(300);
  ok((await p.evaluate(() => window.__slides)).length === 0, `${how}: the pill is there at once`);
}

async function copied(p) {
  await p.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined } }); });
  await p.goto(B + '/app/install');
  const button = p.getByRole('button', { name: 'Copy link', exact: true });
  await button.tap();
  const says = p.getByRole('button', { name: 'Link copied', exact: true });
  await says.waitFor({ timeout: 2000 });
  await p.waitForFunction(() => !document.querySelector('.morph-over'), null, { timeout: 2000 });
  ok(await says.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), 'Copy link turns into Link copied, and it fits at 320 px');
  await button.waitFor({ timeout: 5000 });
  ok(true, 'then it can be copied again');
}

(async () => {
  const b = await chromium.launch();
  const all = [];
  const run = async (extra, go) => { const { p, errors } = await start(b, extra); all.push(errors); await go(p); await p.context().close(); };
  await Promise.all([
    run({ viewport: { width: 390, height: 844 } }, async (p) => { await basket(p); await pill(p); }),
    run({ viewport: { width: 320, height: 568 }, colorScheme: 'dark' }, (p) => basket(p, true)),
  ]);
  await run({ viewport: { width: 320, height: 568 } }, unseen);
  await run({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' }, (p) => calm(p, 'less motion on the phone'));
  await run({ viewport: { width: 390, height: 844 }, prefs: { motion: 'reduced' } }, (p) => calm(p, 'less motion in Settings'));
  await run({ viewport: { width: 320, height: 640 }, userAgent: devices['iPhone 13'].userAgent + ' Instagram 412.0.0.29.80' }, copied);
  ok(all.flat().length === 0, 'no page errors: ' + JSON.stringify(all.flat()));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
