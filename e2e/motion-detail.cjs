// Motion in detail (WCW-219): screens change without flying past, sheets keep what is in them
// until they have left, a ticked row waits a beat, one press for everything, weeks turn like pages,
// a hold menu doesn't blink, and nothing moves from under the finger.
//   BASE_URL=http://localhost:3000 node e2e/motion-detail.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

async function start(b, extra = {}) {
  const p = await (await quiet(b, { ...devices['iPhone 13'], ...extra })).newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(B + '/app');
  await p.getByRole('button', { name: /demo data/i }).click();
  await p.waitForSelector('.nav');
  await p.waitForTimeout(900);
  const cdp = await p.context().newCDPSession(p);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  return { p, errors, touch };
}
const middle = async (l) => { const r = await l.boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
const nav = (p, name) => p.getByRole('navigation', { name: 'Main' }).getByRole('link', { name });
const stored = (p, key) => p.evaluate((k) => JSON.parse(localStorage.getItem('wcw-data-v1'))[k], key);
const bring = (l, y = 260) => l.evaluate((e, y) => window.scrollTo(0, e.getBoundingClientRect().top + scrollY - y), y);

async function screens(p) {
  if (!(await p.evaluate(() => typeof document.startViewTransition === 'function'))) return console.log('  · no view transitions in this browser: screens simply swap');
  const during = async (go) => {
    await p.evaluate(() => { window.__vt = new Set(); const t = setInterval(() => document.getAnimations().forEach((a) => a.effect?.pseudoElement && window.__vt.add(a.effect.pseudoElement)), 8); setTimeout(() => clearInterval(t), 900); });
    await go();
    await p.waitForTimeout(950);
    return p.evaluate(() => [...window.__vt].join(' '));
  };
  await p.evaluate(() => window.scrollTo(0, 900));
  const seen = await during(() => nav(p, 'Calendar').click());
  ok(/old\(page-app\)/.test(seen) && /new\(page-app-calendar\)/.test(seen), 'leaving a scrolled screen: the old one fades, the next one comes in');
  ok(!/group\(page/.test(seen), 'and neither is carried to the other’s place (nothing flies past)');
  ok(await p.evaluate(() => document.documentElement.dataset.move) === 'tab', 'a tab changes in place');
  await nav(p, 'Spaces').click(); await p.waitForURL(/spaces/); await p.waitForTimeout(500);
  await during(() => p.getByRole('link', { name: /2 people/ }).first().click());
  ok(await p.evaluate(() => document.documentElement.dataset.move) === 'push', 'a space opened from the list comes in from the side');
  // Tabs in a space change on the page; the page itself is not built again.
  await p.evaluate(() => { document.querySelector('main h1').dataset.mark = 'same'; });
  await p.locator('.space-tabs .astryx-tab').nth(1).click();
  await p.waitForFunction(() => /tab=tasks/.test(location.search));
  await p.waitForTimeout(400);
  ok(await p.evaluate(() => document.querySelector('main h1').dataset.mark) === 'same', 'a tap on a space tab doesn’t rebuild the page');
  await p.getByRole('link', { name: 'Spaces' }).first().click(); await p.waitForURL(/\/app\/spaces/); await p.waitForTimeout(500);
  ok(await p.evaluate(() => document.documentElement.dataset.move) === 'pop', 'and going back up returns it');
  // The tab you are on, tapped again, goes back to the top.
  await nav(p, 'Today').click(); await p.waitForTimeout(600);
  await p.evaluate(() => window.scrollTo(0, 900));
  await nav(p, 'Today').click();
  await p.waitForFunction(() => window.scrollY === 0, null, { timeout: 2500 });
  ok(true, 'the tab you are on takes you back to the top');
}

async function sheets(p) {
  const openShopping = async () => {
    await p.getByRole('button', { name: 'Add', exact: true }).click();
    await p.waitForTimeout(500);
    await p.locator('dialog[open]').getByText('Shopping', { exact: true }).click();
    await p.getByRole('textbox', { name: 'Items' }).waitFor();
    await p.waitForTimeout(500);
  };
  await openShopping();
  const form = p.locator('dialog form').filter({ has: p.locator('textarea') });
  const before = (await form.boundingBox()).height;
  await p.locator('dialog[open]').last().getByRole('button', { name: 'Close', exact: true }).click();
  await p.waitForTimeout(70);
  ok(await form.count() === 1 && (await form.boundingBox()).height > before * 0.9, 'a sheet leaves with everything still in it');
  await form.waitFor({ state: 'detached', timeout: 2500 });
  ok(true, 'and then what was in it is gone');
  // A row that goes: the sheet's edge comes down with it, all the way in one direction.
  await openShopping();
  const items = p.getByRole('textbox', { name: 'Items' });
  await items.fill('milk');
  const many = p.getByRole('group', { name: 'How many' });
  await many.waitFor();
  // Both ways are waited for to their end, not for a fixed time: a busy machine draws nothing for a second
  // now and then, and until the next frame the page still stands where it was half-way (GitHub, 2 January).
  await form.evaluate((f) => Promise.all(document.getAnimations().filter((a) => a.effect.target?.contains(f) && Number.isFinite(a.effect.getComputedTiming().endTime)).map((a) => a.finished.catch(() => {}))));
  // The way down is read from the movement itself, in steps of 20 ms, at the moment the row is taken
  // out: a busy machine draws only a few frames of it. The frames it does draw must never go back up.
  await form.evaluate((f) => {
    const top = () => Math.round(f.getBoundingClientRect().top);
    const w = (window.__edge = { frames: [], steps: null });
    const look = () => { w.frames.push(top()); if (!w.done) requestAnimationFrame(look); };
    look();
    const rows = new MutationObserver(() => {
      const edge = document.getAnimations().find((a) => a.effect.target.contains(f) && a.effect.getKeyframes().every((k) => k.height));
      if (!edge) return;
      rows.disconnect();
      edge.pause();
      w.steps = Array.from({ length: 14 }, (_, k) => { edge.currentTime = k * 20; return top(); });
      edge.currentTime = 0;
      edge.play();
      w.end = edge.finished.catch(() => {});
    });
    rows.observe(f, { childList: true, subtree: true });
  });
  await items.fill('');
  await many.waitFor({ state: 'detached' });
  const { frames, steps } = await form.evaluate(async (f) => { const w = window.__edge; await w.end; w.done = true; w.frames.push(Math.round(f.getBoundingClientRect().top)); return w; });
  const down = (l) => l.every((t, i) => !i || t >= l[i - 1]);
  console.log(`  · the edge in steps: ${steps}; as drawn: ${[...new Set(frames)]}`);
  ok(steps && new Set(steps).size > 3 && steps[0] === frames[0] && down(steps) && down([...steps, frames.at(-1)]), `a row that leaves a form takes the sheet’s edge with it (${steps ? new Set(steps).size : 'no'} places)`);
  ok(frames.at(-1) > frames[0] && down(frames), `without a blink (${frames.length} frames, ${frames[0]} to ${frames.at(-1)} px)`);
  // Saving twice in a hurry saves once.
  const had = (await stored(p, 'shopping')).length;
  await p.getByRole('textbox', { name: 'Items' }).fill('Lemons');
  const save = p.locator('dialog[open]').last().locator('button[type=submit]');
  await save.scrollIntoViewIfNeeded(); await p.waitForTimeout(400);
  const [x, y] = await middle(save);
  await p.mouse.click(x, y); await p.mouse.click(x, y);
  await p.waitForTimeout(300);
  ok((await stored(p, 'shopping')).length === had + 1, 'a second tap on Add while the sheet leaves adds nothing twice');
  // The mark that flies into the message is above it, not behind.
  const fly = p.locator('.moment.is-flying');
  await fly.waitFor({ state: 'attached', timeout: 1500 });
  ok(await fly.evaluate((e) => e.matches(':popover-open')), 'the mark flies above the message, not behind it');
  await fly.waitFor({ state: 'detached', timeout: 2500 });
  await p.waitForTimeout(500);
}

async function ticks(p) {
  await p.goto(B + '/app'); await p.waitForSelector('.today-widget'); await p.waitForTimeout(900);
  const row = (name) => p.locator('[data-widget="shopping"] li').filter({ has: p.getByRole('checkbox', { name: `In the basket: ${name}` }) });
  const box = (name) => p.getByRole('checkbox', { name: `In the basket: ${name}` }).first();
  // Four or fewer are listed on Today; the sheet test above added one.
  const names = (await stored(p, 'shopping')).filter((x) => !x.done).map((x) => x.title);
  for (const extra of names.slice(4)) await p.evaluate((t) => { const d = JSON.parse(localStorage.getItem('wcw-data-v1')); d.shopping = d.shopping.filter((x) => x.title !== t); localStorage.setItem('wcw-data-v1', JSON.stringify(d)); }, extra);
  if (names.length > 4) { await p.reload(); await p.waitForSelector('.today-widget'); await p.waitForTimeout(900); }
  const [one, two] = names;
  await bring(row(one));
  // Timed inside the page: the beat is shorter than a round trip on a busy machine.
  const seen = await p.evaluate(async ([a, b]) => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const li = a.closest('li');
    const done = () => JSON.parse(localStorage.getItem('wcw-data-v1')).shopping.filter((x) => x.done).length;
    const before = done();
    a.click(); await wait(120);
    const first = { stays: li.isConnected, line: !!li.querySelector('.strike[data-on]'), saved: done() === before + 1 };
    await wait(330); b.click(); await wait(420);
    return { ...first, still: li.isConnected };
  }, [await box(one).elementHandle(), await box(two).elementHandle()]);
  ok(seen.stays && seen.line, 'a ticked item stays where it is, with a line drawn through it');
  ok(seen.saved, 'while it is already done in the data');
  ok(seen.still, 'ticking the next one starts the beat again: nothing moves under the thumb');
  await row(two).waitFor({ state: 'detached', timeout: 2500 });
  ok(await row(one).count() === 0, 'then they leave together');
  // The card closes up with its rows: its edge travels, and the last row is never cut off on the way.
  const closing = await p.evaluate(async (li) => {
    const card = li.closest('.astryx-card'), seen = [], from = performance.now();
    li.querySelector('input').click();
    await new Promise((done) => {
      const look = () => {
        const edge = card.getBoundingClientRect(), last = [...card.querySelectorAll('li')].pop().getBoundingClientRect();
        seen.push([Math.round(edge.height), Math.round(last.bottom - edge.bottom)]);
        if (performance.now() - from < 1700) requestAnimationFrame(look); else done();
      };
      look();
    });
    return { heights: new Set(seen.map(([h]) => h)).size, over: Math.max(...seen.map(([, o]) => o)) };
  }, await p.locator('[data-widget="tasks"] li').first().elementHandle());
  ok(closing.heights > 3 && closing.over <= 6, `the card closes up with its rows (${closing.heights} heights, last row at most ${closing.over} px over the edge)`);

  // A to-do: the seal sits on its own row, and a second tap takes it all back.
  const task = p.locator('[data-widget="tasks"] li').first();
  await bring(task);
  const title = (await task.locator('.strike').innerText()).trim();
  const check = p.getByRole('checkbox', { name: `Done: ${title}` }).first();
  await check.click();
  const seal = p.locator('.moment-done');
  await seal.waitFor({ state: 'attached', timeout: 1000 });
  const gap = await p.evaluate((t) => { const s = document.querySelector('.moment-done svg').getBoundingClientRect(); const c = document.querySelector(`[data-widget="tasks"] li input[aria-label="Done: ${t}"], [data-widget="tasks"] li input`).getBoundingClientRect(); return Math.abs(s.top + s.height / 2 - (c.top + c.height / 2)); }, title);
  ok(gap < 14, `the seal is on the row that was ticked (${gap.toFixed(0)} px off)`);
  await check.click();
  await p.waitForTimeout(300);
  ok((await stored(p, 'tasks')).find((t) => t.title === title).done === false && await task.locator('.strike[data-on]').count() === 0, 'tapped again before it left: a slip, and it is simply back');
  await p.waitForTimeout(600);
  ok(await p.locator('.astryx-toast').count() === 0, 'and its message is gone with it');
}

async function presses(p, touch) {
  await p.goto(B + '/app'); await p.waitForSelector('.nav .add'); await p.waitForTimeout(1200);
  const held = async (l) => {
    const [x, y] = await middle(l);
    await touch('touchStart', x, y);
    await p.waitForTimeout(320);
    const s = await l.evaluate((e) => parseFloat(getComputedStyle(e).scale) || 1);
    await touch('touchMove', x, y + 60); await touch('touchEnd');
    await p.waitForTimeout(450);
    return [s, await l.evaluate((e) => getComputedStyle(e).scale)];
  };
  for (const [what, l] of [['a tab', nav(p, 'Calendar')], ['a day', p.locator('.week-day-btn').nth(1)], ['a button', p.getByRole('button', { name: 'Arrange Today' })], ['a chip', p.locator('.scroll-row button').nth(1)]]) {
    await l.evaluate((e) => { if (!e.closest('.nav')) window.scrollTo(0, e.getBoundingClientRect().top + scrollY - 300); });
    await p.waitForTimeout(200);
    const [down, up] = await held(l);
    ok(down > 0.87 && down < 0.99 && up === 'none', `${what} dips under the finger and comes back (${down})`);
  }
  const add = p.getByRole('button', { name: 'Add', exact: true });
  await add.tap(); await p.waitForTimeout(700);
  await p.keyboard.press('Escape'); await p.waitForTimeout(700);
  ok(await add.locator('svg').evaluate((e) => getComputedStyle(e).transform) === 'none', 'after a tap on + it doesn’t stay turned');
}

async function weeks(p, touch, reduced = false) {
  await p.goto(B + '/app/calendar'); await p.waitForSelector('.weekstrip'); await p.waitForTimeout(700);
  const first = () => p.locator('.weekday').first().getAttribute('aria-label');
  const drag = async (dx, end) => {
    const [, y] = await middle(p.locator('.weekstrip').first());
    const x = dx < 0 ? 300 : 90;
    await touch('touchStart', x, y);
    for (let i = 1; i <= 12; i++) { await touch('touchMove', x + (dx * i) / 12, y); await p.waitForTimeout(18); }
    const mid = await p.evaluate(() => ({ beside: document.querySelectorAll('.pager-beside[inert]').length, x: new DOMMatrix(getComputedStyle(document.querySelector('.pager-strip')).transform).m41 }));
    if (end) await end(x + dx, y);
    await touch('touchEnd');
    return mid;
  };
  const here = await first();
  const mid = await drag(-150);
  if (reduced) ok(mid.beside === 0 && mid.x === 0, 'reduced motion: the week doesn’t move with the finger');
  else ok(mid.beside === 2 && mid.x < -120, `the week follows the finger, the next one beside it (${Math.round(mid.x)} px)`);
  await p.waitForTimeout(800);
  const next = await first();
  ok(next !== here && await p.locator('.pager-beside').count() === 0, `let go: the next week (${next.split(',').slice(0, 2).join(',')})`);
  if (reduced) return;
  await drag(-60, async (x, y) => { for (let i = 1; i <= 8; i++) { await touch('touchMove', x + i * 6, y); await p.waitForTimeout(18); } });
  await p.waitForTimeout(800);
  ok(await first() === next, 'pulled back at the end: it stays');
  await p.getByRole('button', { name: 'Back to today' }).click();
  await p.waitForTimeout(800);
  ok(await first() === here, '“Back to today” turns back');
  // The chosen day: its fill slides, then the day wears its own again. (Not a fixed day: on a Friday the sixth one is today, and chosen already.)
  const day = p.locator('.weekday').nth(await p.locator('.weekday').evaluateAll((els) => els.findLastIndex((el) => el.getAttribute('aria-pressed') !== 'true')));
  await day.click();
  await p.waitForTimeout(60);
  ok(await p.locator('.weekstrip[data-sliding]').count() === 1, 'the chosen day’s fill slides over');
  await p.waitForTimeout(600);
  ok(await p.locator('.weekstrip[data-sliding]').count() === 0 && await day.getAttribute('aria-pressed') === 'true', 'and rests on the day');
}

async function answers(p, touch) {
  // Holding a row: the menu stays when the finger lifts (the browser used to close it and it opened twice).
  await p.goto(B + '/app'); await p.waitForSelector('[data-widget="tasks"] li'); await p.waitForTimeout(900);
  const row = p.locator('[data-widget="tasks"] li').first();
  await bring(row);
  await p.evaluate(() => { window.__shut = 0; document.addEventListener('toggle', (e) => { if (e.newState === 'closed') window.__shut++; }, true); });
  const [x, y] = await middle(row);
  await touch('touchStart', x, y); await p.waitForTimeout(900); await touch('touchEnd');
  await p.waitForTimeout(400);
  ok(await p.getByRole('menuitem', { name: 'Edit' }).isVisible() && await p.evaluate(() => window.__shut) === 0, 'the hold menu stays put when the finger lifts');
  await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  ok(!(await p.getByRole('menuitem', { name: 'Edit' }).isVisible()), 'and closes when asked');

  // "Arrange Today" is the last thing on the page: its answer comes out from behind the tab bar.
  await p.getByRole('button', { name: 'Arrange Today' }).click();
  await p.waitForTimeout(1100);
  const low = await p.evaluate(() => [...document.querySelectorAll('.today-arrange .fold')].at(-1).getBoundingClientRect().bottom - document.querySelector('.nav').getBoundingClientRect().top);
  ok(low < 0, `what a button opens at the foot of the page is in view (${Math.round(-low)} px above the bar)`);

  // Ticking a time on Find time: the list stays under the finger, the bar can be read.
  await p.goto(B + '/app/find-time'); await p.waitForTimeout(1200);
  const box = p.locator('main input[type=checkbox]').first();
  await bring(box, 300);
  const at = (await box.boundingBox()).y;
  await box.check(); await p.waitForTimeout(500);
  ok(Math.abs((await box.boundingBox()).y - at) < 1, 'ticking a time doesn’t move the times');
  ok(await p.locator('.floating button').evaluate((e) => { const c = getComputedStyle(e); return c.opacity === '1' && !/, 0(\.\d+)?\)$/.test(c.backgroundColor); }), 'and what the bar says stands on solid ground');
  await box.uncheck(); await p.waitForTimeout(500);
  ok(await p.locator('.floating').count() === 0, 'nothing picked: the bar leaves');

  // Light to dark fades over; afterwards nothing of the fade is left on the page.
  await p.goto(B + '/app/settings'); await p.waitForTimeout(900);
  await p.getByText('Dark', { exact: true }).first().click();
  await p.waitForFunction(() => document.documentElement.dataset.theme === 'dark' && !('recolour' in document.documentElement.dataset), null, { timeout: 3000 });
  ok(true, 'the theme changes, and the fade cleans up after itself');
  await p.getByText('Light', { exact: true }).first().click();
  await p.waitForFunction(() => document.documentElement.dataset.theme === 'light', null, { timeout: 3000 });
}

(async () => {
  const b = await chromium.launch();
  {
    const { p, errors, touch } = await start(b);
    await screens(p);
    await sheets(p);
    await ticks(p);
    await presses(p, touch);
    await weeks(p, touch);
    await answers(p, touch);
    ok(errors.length === 0, 'no page errors: ' + JSON.stringify(errors));
    const log = await p.evaluate(() => localStorage.getItem('wcw-diagnostics'));
    ok(!log || log === '[]', 'and nothing in the app’s own error log: ' + log);
    await p.context().close();
  }
  {
    const { p, errors, touch } = await start(b, { reducedMotion: 'reduce' });
    const add = p.getByRole('button', { name: 'Add', exact: true });
    const [x, y] = await middle(add);
    await touch('touchStart', x, y); await p.waitForTimeout(320);
    ok(await add.evaluate((e) => getComputedStyle(e).scale) === 'none', 'reduced motion: a press doesn’t move anything');
    await touch('touchMove', x, y - 80); await touch('touchEnd');
    await weeks(p, touch, true);
    ok(errors.length === 0, 'reduced motion, no page errors: ' + JSON.stringify(errors));
  }
  {
    // Less motion chosen in the app, with the phone's own setting off: what is moved from script stops too.
    const { p, errors } = await start(b);
    await p.evaluate(() => localStorage.setItem('wcw-prefs', JSON.stringify({ motion: 'reduced' })));
    const moves = async (path, on, tap) => {
      await p.goto(B + path); await p.waitForSelector(on); await p.waitForTimeout(900);
      await p.evaluate(() => {
        const real = Element.prototype.animate;
        window.__moves = 0;
        Element.prototype.animate = function (frames, how) {
          if ((typeof how === 'number' ? how : how?.duration) > 20 && /translate|transform|scale|height/.test(JSON.stringify(frames))) window.__moves++;
          return real.call(this, frames, how);
        };
      });
      const it = p.locator(on).first();
      await bring(it); await tap(it); await p.waitForTimeout(1300);
      return p.evaluate(() => window.__moves);
    };
    const rows = await p.locator('[data-widget="tasks"] li').count();
    ok(await moves('/app', '[data-widget="tasks"] li', (l) => l.locator('input').click()) === 0 && await p.locator('[data-widget="tasks"] li').count() < rows, 'less motion set in the app: a ticked row leaves and nothing slides');
    ok(await moves('/app/help', '.astryx-collapsible-trigger', (l) => l.click()) === 0, 'and an answer in Help is simply there');
    ok(errors.length === 0, 'less motion, no page errors: ' + JSON.stringify(errors));
  }
  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
