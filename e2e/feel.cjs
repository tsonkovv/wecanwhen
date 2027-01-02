// How things move from one place to another (WCW-255): what you tick flies into the basket, the pill
// under a row stretches on its way, a copied link says so in its own button; and the same with less motion.
// Watched from inside the page as it happens, never by counting drawn frames.
//   BASE_URL=http://localhost:3000 node e2e/feel.cjs
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path');
const { quiet } = require('./quiet-guide.cjs');
const DICT = { en: {} };
for (const l of ['cs', 'pl', 'uk', 'bg']) DICT[l] = JSON.parse(fs.readFileSync(path.join(__dirname, `../src/lib/i18n/messages/${l}.json`), 'utf8'));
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
        for (const e of m.addedNodes) if (e.classList?.contains('slip')) queueMicrotask(() => window.__flights.push({ name: e.textContent, says: e.getAttribute('aria-hidden') !== 'true', standing: names(e.textContent), high: e.offsetHeight, tall: Math.max(...[...document.querySelectorAll('main .strike')].filter((x) => x.textContent === e.textContent).map((x) => x.getBoundingClientRect().height)), turning: !!document.querySelector('main h2 .roll-col[data-turns]') }));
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
  ok(!two[0].turning, 'the count stands still until something lands');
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

/** Three at once into an empty basket: the count starts at one and only goes up. */
async function counting(p) {
  await list(p);
  await p.evaluate(() => {
    window.__counts = [];
    new MutationObserver(() => {
      const roll = [...document.querySelectorAll('main h2 .roll')].find((e) => /basket/.test(e.textContent)), n = roll && Number(/\d+/.exec(roll.querySelector('.sr-only').textContent)[0]);
      if (n && window.__counts.at(-1)?.n !== n) window.__counts.push({ n, rolls: roll.hasAttribute('data-rolling') });
    }).observe(document.querySelector('main'), { childList: true, subtree: true, characterData: true, attributes: true });
    // A name that waits its turn is on paper already, as the list under it has changed.
    window.__bare = 0;
    const look = () => {
      for (const e of document.querySelectorAll('.slip')) {
        const age = e.getAnimations()[0]?.currentTime ?? 999, alpha = /, ([\d.]+)\)$/.exec(getComputedStyle(e).backgroundColor.replace(/^rgb\(.*/, 'x, 1)'))[1];
        if (age < 300 && Number(alpha) < 0.9) window.__bare++;
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  for (let i = 0; i < 3; i++) { await open(p).first().tap(); await p.waitForTimeout(60); }
  await heading(p, 3).waitFor({ timeout: 6000 });
  const seen = await p.evaluate(() => window.__counts);
  ok(await p.locator('main h2 .roll-face').last().innerText() === 'In the basket · ', 'the words beside the figure are text, so a browser can translate them');
  ok((await p.evaluate(() => window.__bare)) === 0, 'names that wait their turn lie on paper, not over other words');
  ok(seen[0].n === 1 && !seen[0].rolls && seen.every((c, i) => !i || c.n > seen[i - 1].n) && seen.at(-1).n === 3, 'three into an empty basket: the count starts at 1 and only goes up ' + JSON.stringify(seen.map((c) => c.n)));
}

/** A name of several lines flies as it is read; under a sheet that was opened meanwhile nothing flies. */
async function longName(p) {
  await list(p);
  const long = 'Gluten-free bread rolls for the barbecue on Saturday evening';
  await p.getByRole('textbox', { name: 'Add shopping items' }).fill(long);
  await p.keyboard.press('Enter');
  const box = p.getByRole('tabpanel').getByRole('checkbox', { name: new RegExp(long) });
  await box.evaluate((e) => e.closest('[data-hold-key]').scrollIntoView({ block: 'center' })); await p.waitForTimeout(600);
  await box.tap();
  await p.waitForFunction(() => window.__flights.length === 1, null, { timeout: 4000 });
  await settled(p);
  const [f] = await flights(p);
  ok(f.tall > 40 && Math.abs(f.high - 12 - f.tall) <= 6, `a long name keeps its lines on the way (${Math.round(f.tall)} px high)`);
  const plus = p.locator('.nav').getByRole('button', { name: 'Add' }), title = p.getByRole('heading', { name: 'Add something' });
  await plus.click(); await title.waitFor(); await p.waitForTimeout(500); await p.keyboard.press('Escape'); await title.waitFor({ state: 'hidden' }); await p.waitForTimeout(700);
  await open(p).first().tap(); await plus.click(); await title.waitFor(); await p.waitForTimeout(1200);
  ok((await flights(p)).length === 0, 'nothing flies over a sheet that was opened right after');
}

async function unseen(p) {
  await list(p);
  await open(p).first().tap();
  await heading(p, 1).waitFor({ state: 'attached', timeout: 3000 });
  await p.waitForTimeout(400);
  ok((await flights(p)).length === 0, 'with the basket further down the page nothing flies anywhere');
}

/** Nothing flies over an item's menu that was opened right after the tick, nor over one opened while it flies. */
async function underMenu(p) {
  await list(p);
  const more = () => p.getByRole('tabpanel').getByRole('button', { name: /^More for/ }), menu = p.locator('.item-spotlight');
  await open(p).first().tap(); await more().nth(2).tap(); await menu.waitFor({ timeout: 2000 });
  await heading(p, 1).waitFor({ timeout: 3000 }); await p.waitForTimeout(300);
  ok((await flights(p)).length === 0 && await menu.count() === 1, 'a menu opened right after the tick: nothing flies over it');
  await p.keyboard.press('Escape'); await menu.waitFor({ state: 'detached', timeout: 3000 });
  await p.evaluate(() => { window.__both = 0; const look = () => { if (document.querySelector('.slip') && document.querySelector('.item-spotlight')) window.__both++; requestAnimationFrame(look); }; requestAnimationFrame(look); });
  await open(p).first().tap(); await p.waitForSelector('.slip');
  await more().nth(1).evaluate((e) => e.click()); await menu.waitFor({ timeout: 2000 }); await p.waitForTimeout(500);
  ok(await p.evaluate(() => window.__both) <= 1 && await p.locator('main .strike').evaluateAll((all) => all.every((e) => getComputedStyle(e).visibility === 'visible')), 'opened while it flies: the name is in its row at once');
}

/** The new row can end up under the tab bar (a low screen) or under the analytics question (a new phone; here a
    stand-in for its card, which only a build with a key shows): the name goes no further than that. */
async function over(p, what, called, top) {
  await list(p);
  if (what === '.consent-card') await p.evaluate(() => { document.body.insertAdjacentHTML('beforeend', '<section class="consent-card"><h2>Help us make WeCanWhen better?</h2><p>With your OK we send seven anonymous steps. Never your name, email, plans or shifts. No ads. How we handle data</p><div class="consent-actions"><button class="btn small">No thanks</button></div></section>'); });
  await p.evaluate(([what, top]) => {
    const first = document.querySelector('[role=tabpanel] [data-hold-key]'); window.scrollTo(0, first.getBoundingClientRect().top + scrollY - top);
    window.__deep = -999;
    const look = () => { const bar = document.querySelector(what).getBoundingClientRect().top; for (const e of document.querySelectorAll('.slip .strike')) window.__deep = Math.max(window.__deep, e.getBoundingClientRect().bottom - bar); requestAnimationFrame(look); };
    requestAnimationFrame(look);
  }, [what, top]);
  await p.waitForTimeout(300);
  for (let i = 0; i < 3; i++) { await open(p).first().tap(); await p.waitForFunction(() => window.__flights.length > 0, null, { timeout: 4000 }); await settled(p); await flights(p); }
  const deep = Math.round(await p.evaluate(() => window.__deep));
  ok(deep <= 2 && await p.locator('main .strike').evaluateAll((all) => all.every((e) => getComputedStyle(e).visibility === 'visible')), `a name never flies over ${called} (${deep} px)`);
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

/** Safari before 17.4 drops generated text with an alternative: the plain form must stand beside it, else whole headings are blank. */
async function plainDigits(p) {
  const kinds = await p.evaluate(() => {
    const found = { plain: [], alt: [] };
    const read = (rules, inside) => { for (const r of rules) { if (r.cssRules && r.conditionText) read(r.cssRules, inside || /content/.test(r.conditionText)); if (/\.roll-(c|col)::?(before|after)/.test(r.selectorText ?? '') && r.style?.content) found[inside ? 'alt' : 'plain'].push(r.selectorText); } };
    for (const s of document.styleSheets) { try { read(s.cssRules, false); } catch { /* not ours */ } }
    return { plain: found.plain.join().split(',').filter(Boolean).length, alt: found.alt.join().split(',').filter(Boolean).length };
  });
  ok(kinds.plain === 3 && kinds.alt === 3, 'rolling digits are drawn in an older Safari too ' + JSON.stringify(kinds));
}

/** Android offers two buttons in an app's own browser: whole words in every language, before and after. */
async function twoButtons(b, lang, textSize = 'm') {
  const t = (k) => DICT[lang][k] ?? k;
  const p = await (await quiet(b, { ...devices['Pixel 7'], viewport: { width: 320, height: 640 }, userAgent: devices['Pixel 7'].userAgent + ' Instagram 412.0.0.29.80 Android' })).newPage();
  await p.addInitScript(([language, size]) => {
    if (!localStorage.getItem('wcw-prefs')) localStorage.setItem('wcw-prefs', JSON.stringify({ language, textSize: size }));
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined } });
  }, [lang, textSize]);
  await p.goto(B + '/app');
  await p.getByRole('button', { name: t('Just exploring? Try it with demo data') }).click(); await p.waitForSelector('.nav');
  await p.goto(B + '/app/install');
  const cut = (loc) => loc.evaluate((e) => [e, ...e.querySelectorAll('*')].some((x) => x.textContent && x.clientWidth && x.scrollWidth > x.clientWidth + 1));
  const copy = p.getByRole('button', { name: t('Copy link'), exact: true });
  await copy.waitFor();
  const first = await cut(copy) || await cut(p.getByRole('button', { name: t('Open in browser'), exact: true }));
  await copy.tap();
  const says = p.getByRole('button', { name: t('Copied'), exact: true });
  await says.waitFor({ timeout: 2000 });
  await p.waitForFunction(() => !document.querySelector('.morph-over'), null, { timeout: 2000 });
  ok(!first && !(await cut(says)), `${lang}${textSize === 'm' ? '' : `, text ${textSize}`}: both buttons in an app's browser fit at 320 px, before and after copying`);
  await p.context().close();
}

/** Less motion chosen in the app: the filled tick is there with the word, not a blank disc first. */
async function copiedCalm(p) {
  await p.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined } }); });
  await p.goto(B + '/app/install');
  await p.getByRole('button', { name: 'Copy link', exact: true }).waitFor();
  await p.evaluate(() => {
    const look = () => { const m = document.querySelector('.done-mark[data-state="done"]'); if (!m) return requestAnimationFrame(look); window.__mark = [getComputedStyle(m.querySelector('.dm-arc')).strokeWidth, getComputedStyle(m.querySelector('.dm-tick')).strokeDashoffset].map(parseFloat); };
    look();
  });
  await p.getByRole('button', { name: 'Copy link', exact: true }).tap();
  await p.waitForFunction(() => window.__mark, null, { timeout: 2000 });
  const [disc, tick] = await p.evaluate(() => window.__mark);
  ok(disc === 20 && tick === 0, `less motion in Settings: the tick is there at once (${disc}, ${tick})`);
}

/** In a style of its own colours the slip is made of that style's paper. */
async function meadow(p) {
  await list(p);
  await p.evaluate(() => new MutationObserver((all) => { for (const m of all) for (const e of m.addedNodes) if (e.classList?.contains('slip')) window.__paper ??= [getComputedStyle(e).backgroundColor, document.documentElement.dataset.look]; }).observe(document.documentElement, { childList: true, subtree: true }));
  await open(p).first().tap();
  await p.waitForFunction(() => window.__paper, null, { timeout: 4000 });
  const [paper, look] = await p.evaluate(() => window.__paper);
  ok(look === 'meadow' && paper === 'rgb(24, 34, 27)', `Meadow, dark: the slip is Meadow's paper, not the first style's (${paper})`);
}

async function copied(p) {
  await p.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined } }); });
  await p.goto(B + '/app/install');
  const button = p.getByRole('button', { name: 'Copy link', exact: true });
  await button.tap();
  const says = p.getByRole('button', { name: 'Copied', exact: true });
  await says.waitFor({ timeout: 2000 });
  await p.waitForFunction(() => !document.querySelector('.morph-over'), null, { timeout: 2000 });
  ok(await says.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), 'Copy link turns into Copied, and it fits at 320 px');
  await button.waitFor({ timeout: 5000 });
  ok(true, 'then it can be copied again');
}

(async () => {
  const b = await chromium.launch();
  const all = [];
  const run = async (extra, go) => { const { p, errors } = await start(b, extra); all.push(errors); await go(p); await p.context().close(); };
  await Promise.all([
    run({ viewport: { width: 390, height: 844 } }, async (p) => { await basket(p); await pill(p); await plainDigits(p); }),
    run({ viewport: { width: 320, height: 568 }, colorScheme: 'dark' }, (p) => basket(p, true)),
  ]);
  await Promise.all([
    run({ viewport: { width: 320, height: 568 } }, unseen),
    run({ viewport: { width: 320, height: 640 } }, longName),
    run({ viewport: { width: 390, height: 844 } }, counting),
  ]);
  await Promise.all([
    run({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' }, (p) => calm(p, 'less motion on the phone')),
    run({ viewport: { width: 390, height: 844 }, prefs: { motion: 'reduced' } }, (p) => calm(p, 'less motion in Settings')),
    run({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', prefs: { look: 'meadow' } }, meadow),
  ]);
  await Promise.all([
    run({ viewport: { width: 390, height: 844 } }, underMenu),
    run({ viewport: { width: 390, height: 438 } }, (p) => over(p, '.nav', 'the tab bar', 60)),
  ]);
  await run({ viewport: { width: 390, height: 844 } }, (p) => over(p, '.consent-card', 'the analytics question', 325));
  for (const lang of ['en', 'cs', 'pl', 'uk', 'bg']) await twoButtons(b, lang);
  // The longest words in the biggest text: the mark beside them needs room too.
  await twoButtons(b, 'uk', 'xl');
  const inside = { viewport: { width: 320, height: 640 }, userAgent: devices['iPhone 13'].userAgent + ' Instagram 412.0.0.29.80' };
  await Promise.all([run(inside, copied), run({ ...inside, prefs: { motion: 'reduced' } }, copiedCalm)]);
  ok(all.flat().length === 0, 'no page errors: ' + JSON.stringify(all.flat()));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
