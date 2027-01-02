// Design in detail (WCW-220): a way back from every screen, menus that open under their button and
// can be read, controls that look like controls, the next time together in one row on Today, and buttons
// that answer where you touch them.
//   BASE_URL=http://localhost:3000 node e2e/design-detail.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

async function start(b, extra = {}, lang = '') {
  const ctx = await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB', ...extra });
  if (lang) await ctx.addInitScript((l) => { try { localStorage.setItem('wcw-prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('wcw-prefs') || '{}'), language: l })); } catch {} }, lang);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(B + '/app');
  await p.getByRole('button', { name: /demo|демо/i }).first().click();
  await p.waitForSelector('.nav');
  await p.waitForTimeout(900);
  return { p, errors };
}
const lit = (p) => p.locator('.nav [aria-current="page"]').innerText().catch(() => '');
const back = (p) => p.locator('.back-link a').filter({ visible: true }).first();

async function wayBack(p) {
  await p.evaluate(() => window.scrollTo(0, 60));
  await p.getByTestId('countdown').tap({ position: { x: 36, y: 40 } });
  await p.waitForURL(/find-time/); await p.waitForTimeout(600);
  ok(await back(p).getAttribute('aria-label') === 'Back to Today', 'opened from Today, Find time says the way back is Today');
  const steps = await p.evaluate(() => history.length);
  await back(p).tap(); await p.waitForURL(/\/app$/); await p.waitForTimeout(600);
  ok(Math.abs(await p.evaluate(() => scrollY) - 60) < 2, 'and it puts you back on the spot you left');
  ok(await p.evaluate(() => history.length) === steps, 'without adding a step for the phone’s own Back to go through');
  ok(await p.evaluate(() => document.documentElement.dataset.move) === 'pop', 'the screen leaves the way it came in');
  // Two screens in, and out again; a space opens on the tab you left.
  await p.goto(B + '/app/spaces'); await p.waitForTimeout(500);
  await p.getByRole('link', { name: /2 people/ }).first().tap(); await p.waitForURL(/space\?id/); await p.waitForTimeout(500);
  await p.locator('.space-tabs .astryx-tab', { hasText: 'Costs' }).tap(); await p.waitForFunction(() => /tab=money/.test(location.search));
  await p.locator('.space-findtime').tap(); await p.waitForURL(/find-time/); await p.waitForTimeout(500);
  ok(await back(p).innerText() === 'Home', 'from a space, the way back has the space’s own name');
  await p.locator('main a[href^="/app/paint"]').filter({ visible: true }).first().tap(); await p.waitForURL(/paint/); await p.waitForTimeout(500);
  await back(p).tap(); await p.waitForURL(/find-time/); await p.waitForTimeout(500);
  await back(p).tap(); await p.waitForURL(/tab=money/);
  ok(true, 'two steps in, two steps out, onto the space’s Costs again');
  for (const [path, tab, name] of [['/app/you', 'Today', 'Today'], ['/app/notifications', 'Today', 'Settings'], ['/app/tips', 'Today', 'Settings'], ['/app/help', 'Today', 'Settings'], ['/app/gift', 'Today', 'Settings'], ['/app/settings', 'Today', 'Settings'], ['/app/install', 'Today', 'Settings'], ['/app/pro', 'Today', 'Settings'], ['/app/paint', 'Calendar', 'Calendar'], ['/app/import', 'Calendar', 'Calendar'], ['/app/find-time', 'Calendar', 'Calendar']]) {
    await p.goto(B + path); await back(p).waitFor(); await p.waitForTimeout(150);
    if (await lit(p) !== tab || await back(p).innerText() !== name) throw new Error(`FAIL: ${path}: tab "${await lit(p)}", back "${await back(p).innerText()}"`);
  }
  ok(true, 'opened by a link, every such screen lights its tab and leads back to it');
  const small = await back(p).boundingBox();
  ok(small.height >= 44, `the way back is a full thumb target (${Math.round(small.height)} px)`);
}

async function menus(b) {
  for (const reducedMotion of ['reduce', 'no-preference']) {
    const { p } = await start(b, { reducedMotion });
    const more = p.locator('[data-widget="tasks"] li').first().getByRole('button', { name: /More for/ });
    await more.evaluate((e) => window.scrollTo(0, e.getBoundingClientRect().top + scrollY - 300)); await p.waitForTimeout(300);
    await more.tap(); await p.waitForTimeout(500);
    const menu = p.locator('[role="menu"]').filter({ visible: true }).first();
    const [m, a] = [await menu.boundingBox(), await more.boundingBox()];
    ok(m.x + m.width > a.x + a.width / 2 && m.x > 60, `the first menu opens under its button, not across the card (motion: ${reducedMotion})`);
    ok(await menu.evaluate((e) => e.closest('[popover]').matches(':popover-open')), 'and is open');
    // The pane is the menu itself or something around it: the most solid of them.
    const pane = await menu.evaluate((e) => { let best = 0; const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); for (let x = e; x && !x.matches('.hold-area, body'); x = x.parentElement) { c.clearRect(0, 0, 1, 1); c.fillStyle = '#0000'; c.fillStyle = getComputedStyle(x).backgroundColor; c.fillRect(0, 0, 1, 1); best = Math.max(best, c.getImageData(0, 0, 1, 1).data[3] / 255); } return best; });
    ok(pane >= 0.95, `the rows under it don’t show through (${Math.round(pane * 100)} % solid)`);
    await p.context().close();
  }
}

async function controls(p) {
  await p.goto(B + '/app/settings'); await p.waitForSelector('.astryx-switch-thumb');
  const knobs = await p.locator('.astryx-switch-thumb').evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor));
  ok(knobs.length > 2 && knobs.every((c) => !/\/|rgba/.test(c)), 'a switch’s knob is solid, on or off');
  const plain = p.locator('.astryx-button[data-variant="secondary"]').first();
  await plain.scrollIntoViewIfNeeded();
  const face = await plain.evaluate((e) => { const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); c.fillStyle = getComputedStyle(e).backgroundColor; c.fillRect(0, 0, 1, 1); const [r, g, b, a] = c.getImageData(0, 0, 1, 1).data; return { light: (r + g + b) / 3, a: a / 255 }; });
  ok(face.light > 240 && face.a > 0.7, 'a second button is clear glass, not a grey that looks switched off');
  await p.goto(B + '/app/add?type=event');
  const day = p.locator('.astryx-date-input').first(); await day.waitFor(); await p.waitForTimeout(400);
  const written = (await day.innerText()).trim().split('\n').pop();
  ok(/^\w{3},? \d{1,2} \w{3} \d{4}$/.test(written), `a form writes the day the way the phone does ("${written}")`);
}

async function hero(p) {
  await p.goto(B + '/app'); const cd = p.getByTestId('countdown'); await cd.waitFor(); await p.waitForTimeout(800);
  const box = await cd.boundingBox();
  ok(box.height <= 104, `the next time together is one row; the hours themselves are the Timeline’s (${Math.round(box.height)} px)`);
  const said = (await cd.innerText()).replace(/\u2060/g, '').replace(/\s+/g, ' ');
  ok(/Next evening together/.test(said) && /Tomorrow/.test(said) && /17:00–21:00/.test(said) && /Home/.test(said), `it says when and with whom ("${said}")`);
  ok(!/14:00|22:00/.test(said), 'never anyone’s own hours, which are the timeline’s (Pro, WCW-D70)');
  await cd.getByRole('button', { name: 'Plan it' }).tap();
  const sheet = p.getByRole('dialog'); await sheet.waitFor(); await p.waitForTimeout(500);
  // Inside the four hours, by the one rule for a free time (WCW-252): 18:00 to 20:00 where nothing else is usual.
  const at = (await sheet.innerText()).replace(/\s+/g, ' ');
  ok(/From 18:00 .*Until 20:00|18:00.*20:00/.test(at), 'Plan it opens a plan inside that time, without opening the free times behind it');
  await p.keyboard.press('Escape'); await p.waitForTimeout(500);
}

async function answers(p) {
  await p.goto(B + '/app'); await p.waitForSelector('.scroll-row'); await p.waitForTimeout(900);
  // A chip fills from the spot you touched.
  await p.locator('.scroll-row .astryx-button').first().tap(); await p.waitForTimeout(500);
  const chip = p.locator('.scroll-row .astryx-button', { hasText: 'Home' });
  const box = await chip.boundingBox();
  await p.touchscreen.tap(box.x + 20, box.y + box.height / 2);
  await p.waitForTimeout(650);
  const s = await chip.evaluate((e) => { const c = getComputedStyle(e); return { x: c.getPropertyValue('--px'), fill: c.getPropertyValue('--fill'), bg: c.backgroundColor, accent: getComputedStyle(document.querySelector('.nav .add')).backgroundColor }; });
  ok(Math.abs(parseFloat(s.x) - 20) <= 2 && s.fill === '101%', `a chip fills from where it was touched (${s.x}, ${s.fill})`);
  ok(s.bg === s.accent, 'and ends up really that colour under its words');
  await p.locator('.scroll-row .astryx-button').first().tap(); await p.waitForTimeout(500);
  // The icon of the button you used acts, once; not for a key, not in the tab bar.
  await p.evaluate(() => { window.__acts = []; const was = Element.prototype.animate; Element.prototype.animate = function (k, o) { if (o?.id === 'act') window.__acts.push(this.closest('svg').dataset.i ?? 'chevron'); return was.call(this, k, o); }; });
  const acts = async (go) => { await p.evaluate(() => { window.__acts.length = 0; }); await go(); await p.waitForTimeout(250); return p.evaluate(() => window.__acts.join(' ')); };
  ok(await acts(() => p.locator('.nav').getByRole('link', { name: 'Calendar' }).tap()) === '', 'the tab bar, used all day, stays calm');
  await p.waitForURL(/calendar/); await p.waitForTimeout(500);
  ok(await acts(() => p.getByRole('button', { name: 'Next week' }).tap()) === 'chevron', 'an arrow nudges the way it goes');
  ok(await acts(() => p.getByRole('button', { name: 'Next week' }).press('Enter')) === '', 'not for a key press');
  ok(await acts(() => p.getByRole('button', { name: 'Add plan' }).tap()) === 'plus', 'the + turns as it opens the form');
  await p.locator('dialog[open]').getByRole('button', { name: 'Close' }).tap(); await p.waitForTimeout(800);
  await p.emulateMedia({ reducedMotion: 'reduce' });
  ok(await acts(() => p.getByRole('button', { name: 'Previous week' }).tap()) === '', 'nor with less motion');
  await p.emulateMedia({ reducedMotion: 'no-preference' });
  // A quick-add line's + is a tick for a moment.
  await p.goto(B + '/app/spaces'); await p.getByRole('link', { name: /2 people/ }).first().tap(); await p.waitForURL(/space\?id/); await p.waitForTimeout(500);
  await p.getByRole('textbox', { name: 'Add shopping items' }).fill('Lemons');
  await p.getByRole('button', { name: 'Add shopping items' }).tap();
  await p.locator('.plus-tick[data-on]').waitFor({ timeout: 1500 });
  await p.locator('.plus-tick:not([data-on])').first().waitFor({ timeout: 2500 });
  ok(await p.getByText('Lemons').first().isVisible(), 'the + of a quick-add line says “added” with a tick, then is a + again');
}

async function lists(p) {
  // Between two people the one payment stands with the balance (WCW-226); in a group the way to them leads down.
  await p.locator('.space-tabs .astryx-tab', { hasText: 'Costs' }).tap(); await p.waitForTimeout(500);
  const top = p.getByTestId('costs-summary');
  ok(await top.getByRole('button', { name: 'Mark paid' }).count() === 1 && await p.getByRole('button', { name: 'Mark paid' }).count() === 1 && await p.locator('[id^="settle-"]').count() === 0, 'two people: the balance and what to do about it, once, on top');
  const crew = await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).spaces.find((s) => s.members.length > 2).id);
  await p.goto(`${B}/app/space?id=${crew}&tab=money`); await p.waitForTimeout(700);
  await p.getByRole('button', { name: 'Settle up' }).first().tap(); await p.waitForTimeout(900);
  const settle = await p.locator('[id^="settle-"]').first().boundingBox();
  const view = p.viewportSize();
  ok(settle.y > 0 && settle.y < view.height, 'Settle up brings the payments that would even things out into view');
  await p.waitForTimeout(1600);
  await p.emulateMedia({ reducedMotion: 'reduce' });
  const fill = () => p.locator('[id^="settle-"]').first().evaluate((e) => getComputedStyle(e).backgroundColor);
  const plain = await fill();
  await p.getByRole('button', { name: 'Settle up' }).first().tap(); await p.waitForTimeout(500);
  const found = await fill();
  await p.waitForTimeout(1700);
  ok(found !== plain && await fill() === plain, 'and lights them for a moment, with less motion too');
  await p.emulateMedia({ reducedMotion: 'no-preference' });
  // A row's second line: no dot at the start of a line, no word left alone.
  await p.goto(B + '/app'); await p.waitForSelector('.meta-line'); await p.waitForTimeout(700);
  const stray = await p.evaluate(() => [...document.querySelectorAll('.meta-line')].filter((l) => l.getClientRects().length).flatMap((l) => { const edge = l.getBoundingClientRect().left + parseFloat(getComputedStyle(l).fontSize) * 0.85; return [...l.querySelectorAll('.meta-dot')].filter((d) => { const r = d.getBoundingClientRect(); return r.left < edge - 2 && r.right > edge + 1; }).map(() => l.textContent); }));
  ok(!stray.length, 'no row’s second line starts with a stray dot');
}

(async () => {
  const b = await chromium.launch();
  const { p, errors } = await start(b, { hasTouch: true });
  await wayBack(p);
  await menus(b);
  await controls(p);
  await hero(p);
  await answers(p);
  await lists(p);
  ok(!errors.length, 'no script errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  // Longer words keep whole on the Add tiles, on the smallest phone too.
  for (const width of [390, 320]) {
    const uk = await start(b, { locale: 'uk-UA', viewport: { width, height: 780 } }, 'uk');
    await uk.p.locator('.nav .add').tap(); await uk.p.waitForTimeout(700);
    const bad = await uk.p.evaluate(() => [...document.querySelectorAll('dialog[open] .kind-word')].filter((w) => { const r = document.createRange(); r.selectNodeContents(w); const t = r.getBoundingClientRect(), c = w.closest('.astryx-clickable-card').getBoundingClientRect(); return t.left < c.left + 2 || t.right > c.right - 2 || r.getClientRects().length > 1; }).map((w) => w.textContent));
    ok(!bad.length, `Ukrainian at ${width} px: every word on the Add tiles fits its tile${bad.length ? ': ' + bad.join(', ') : ''}`);
    await uk.p.context().close();
  }
  await b.close();
  console.log('design detail: ok');
})().catch((e) => { console.error(e.message.split('\n').slice(0, 8).join('\n')); process.exit(1); });
