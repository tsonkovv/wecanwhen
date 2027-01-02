// Today as arrangeable cards (WCW-057): a suggested order for the kind of space,
// and, with Pro (WCW-D64; any build with NEXT_PUBLIC_PRO_PREVIEW=1), Arrange
// Today: drag, arrow keys, remove, add back, kept after a reload, reset.
// Without Pro the same button explains the Pro extra and changes nothing.
//   BASE_URL=http://localhost:3000 node e2e/today.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

const cards = (p) => p.$$eval('main .today-widget', (els) => els.map((e) => e.getAttribute('data-widget')));
const LABEL = { next: 'Next shared time', tonight: 'Who’s free tonight', upcoming: 'Coming up this week', polls: 'Polls to decide', tasks: 'Tasks', chores: 'Chores', shopping: 'Shopping', balances: 'Costs', together: 'Free Together link', shifts: 'Timeline', photos: 'Photo of the day', budget: 'Monthly budget' };
const rows = (p) => p.$$eval('ul[aria-label="On Today, in order"] > li[data-astryx-item-key]', (els) => els.map((e) => e.getAttribute('data-astryx-item-key'))).then((k) => k.map((x) => LABEL[x]));

(async () => {
  const b = await chromium.launch();
  const ctx = await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB' });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(B + '/app');
  await p.getByRole('button', { name: /demo data/i }).click();
  await p.waitForSelector('.nav');
  await p.waitForSelector('main .today-widget');

  // Demo data has a household and a friends space: the household order leads.
  const first = await cards(p);
  ok(first[0] === 'next' && first.includes('chores') && first.includes('shopping'), `household order by default (${first.join(', ')})`);
  ok(await p.getByRole('heading', { name: 'Chores' }).isVisible(), 'Chores card shows repeating jobs');
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/today-default.png`, fullPage: true });

  // What to do together and your own days come first; streaks and suggestions stand below them (WCW-250).
  // The row of days in a row starts with the second one (WCW-252): yesterday counts too.
  await p.evaluate(() => {
    const log = JSON.parse(localStorage.getItem('wcw-log-v1') ?? '{}'), d = new Date(), day = (n) => new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate() - n)).toISOString().slice(0, 10);
    localStorage.setItem('wcw-log-v1', JSON.stringify({ ...log, '': { seen: [], ...log[''], days: [day(1), day(0)] } }));
  });
  await p.reload();
  await p.waitForSelector('main .today-widget');
  // With "Today together" switched on (WCW-261) its card stands under what comes next, and the days in a row are on You.
  const DAY = first.includes('day');
  await p.getByTestId(DAY ? 'day-together' : 'log-streak').waitFor();
  const at = await p.evaluate((DAY) => Object.fromEntries([['next', '[data-widget="next"]'], ['days', '[data-widget="shifts"]'], ['streak', DAY ? '[data-widget="day"]' : '[data-testid="log-streak"]'], ['chores', '[data-widget="chores"]'], ['ideas', '[data-testid="remind-start"]']].map(([k, q]) => [k, Math.round(document.querySelector('main ' + q).getBoundingClientRect().top + scrollY)])), DAY);
  const lastCard = await p.evaluate(() => Math.max(...[...document.querySelectorAll('main .today-widget')].map((e) => e.getBoundingClientRect().top + scrollY)));
  ok(at.next < at.days && at.days < at.chores && (DAY ? at.next < at.streak && at.streak < at.days : at.days < at.streak && at.streak < at.chores) && at.ideas > lastCard, `${DAY ? 'today together stands under what comes next' : 'the streak stands under your days'}, the ideas after every card ${JSON.stringify(at)}`);

  // Timeline (WCW-066): second card, your week over a strip that swipes sideways and opens near now.
  ok(first[DAY ? 2 : 1] === 'shifts', 'the Timeline sits under the next shared time');
  ok(await p.getByRole('heading', { name: 'Timeline' }).isVisible(), 'the card is called Timeline');
  ok(await p.locator('.today-widget[data-widget="shifts"]').getByRole('link', { name: 'Paint my days' }).isVisible(), 'its action is Paint my days');
  ok(await p.locator('.today-widget[data-widget="shifts"] .week-strip').isVisible(), 'your week sits on top of the Timeline');
  const strip = p.getByRole('region', { name: /Timeline: today, hour by hour/ });
  ok(await strip.isVisible(), 'the Timeline shows the hour strip');
  const sw = await strip.evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth }));
  ok(sw.sw > sw.cw * 2, `the strip scrolls sideways (${sw.sw} > ${sw.cw})`);
  ok(await strip.locator('[data-who="you"]').count() === 1, 'your own row is on the strip');
  ok(await p.locator('.hrs-faces').isVisible(), 'faces stay pinned beside the strip');
  const go = await strip.evaluate((el) => { const a = el.scrollLeft; el.scrollLeft = a + 300; return el.scrollLeft !== a; });
  ok(go, 'the strip moves when swiped');

  // Looking at the friends space switches to the friends order.
  await p.getByRole('button', { name: 'Thursday crew' }).click();
  await p.waitForTimeout(200);
  const friends = await cards(p);
  ok(friends.includes('polls') || friends.includes('together'), `friends order for a friends space (${friends.join(', ')})`);
  await p.getByRole('button', { name: 'All spaces' }).click();

  await p.getByRole('button', { name: 'Arrange Today' }).click();
  const heading = p.getByRole('heading', { name: 'Arrange Today' });
  await heading.or(p.getByText('Arranging Today comes with Pro')).first().waitFor(); // the editor loads on demand
  const editor = await heading.isVisible();

  if (!editor) {
    ok(await p.getByText('Arranging Today comes with Pro').isVisible(), 'without Pro: a short Pro note, Today unchanged');
    ok(JSON.stringify(await cards(p)) === JSON.stringify(first), 'without Pro the cards stay as suggested');
    // A stored arrangement does nothing without Pro.
    await p.evaluate(() => { const v = JSON.parse(localStorage.getItem('wcw-prefs') || '{}'); v.todayLayout = { order: ['tasks'], hidden: [] }; localStorage.setItem('wcw-prefs', JSON.stringify(v)); });
    await p.reload();
    await p.waitForSelector('main .today-widget');
    ok((await cards(p))[0] === 'next', 'a stored arrangement is ignored without Pro');
  } else {
    ok(true, 'with Pro: Arrange Today opens');
    const before = await rows(p);
    // Drag the second card above the first by its handle.
    const grips = p.locator('ul[aria-label="On Today, in order"] [data-astryx-list-reorder]');
    const g1 = await grips.nth(1).boundingBox();
    const g0 = await grips.nth(0).boundingBox();
    await p.mouse.move(g1.x + g1.width / 2, g1.y + g1.height / 2);
    await p.mouse.down();
    for (let i = 1; i <= 8; i++) await p.mouse.move(g1.x + g1.width / 2, g1.y + g1.height / 2 - ((g1.y - g0.y + 20) * i) / 8);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/today-arrange-drag.png` });
    await p.mouse.up();
    await p.waitForTimeout(100);
    const dragged = await rows(p);
    ok(dragged[0] === before[1] && dragged[1] === before[0], `drag moves a card up (${dragged.slice(0, 2).join(' / ')})`);

    // Keyboard: activate a handle for reorder mode, arrow down, Escape to finish.
    await grips.nth(0).focus();
    await p.keyboard.press('Space');
    await p.keyboard.press('ArrowDown');
    await p.waitForTimeout(150);
    await p.keyboard.press('Escape');
    await p.waitForTimeout(150);
    const keyed = await rows(p);
    ok(keyed[1] === dragged[0], `arrow keys move the card in reorder mode (${keyed.slice(0, 2).join(' / ')})`);

    // Remove one, add one back.
    await p.getByRole('button', { name: `Remove ${keyed[0]}` }).click();
    await p.waitForTimeout(700); // the row collapses on Astryx's layout motion
    ok(!(await rows(p)).includes(keyed[0]), 'remove takes a card off Today');
    await p.getByRole('button', { name: 'Add Who’s free tonight' }).click();
    await p.waitForTimeout(700);
    ok((await rows(p)).at(-1) === 'Who’s free tonight', 'add puts a card at the bottom');
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/today-arrange.png`, fullPage: true });

    await p.getByRole('button', { name: 'Done', exact: true }).click();
    const after = await cards(p);
    ok(after.at(-1) === 'tonight', 'Today shows the new order');
    await p.reload();
    await p.waitForSelector('main .today-widget');
    ok(JSON.stringify(await cards(p)) === JSON.stringify(after), 'arrangement survives a reload');
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/today-arranged.png`, fullPage: true });

    // Settings links back here; reset brings the suggested order back.
    await p.goto(B + '/app/settings');
    await p.getByRole('link', { name: 'Arrange Today' }).click();
    await p.getByRole('heading', { name: 'Arrange Today' }).waitFor();
    await p.getByRole('button', { name: 'Use the suggested order' }).click();
    await p.getByRole('button', { name: 'Done', exact: true }).click();
    ok(JSON.stringify(await cards(p)) === JSON.stringify(first), 'reset restores the suggested order');
  }

  // The strip opens on the hour before now: also when the page's own styles come after it (a first
  // visit on a slow line), and when your first marked time brings it onto the page (WCW-226).
  {
    const at2pm = { ...devices['iPhone 13'], locale: 'en-GB', timezoneId: 'Europe/Prague', serviceWorkers: 'block' };
    const open = async (more = {}) => { const c = await quiet(b, { ...at2pm, ...more }); const q = await c.newPage(); await q.clock.setFixedTime(new Date('2026-12-23T14:00:00+01:00')); return { c, q }; };
    const nearNow = (q) => q.waitForFunction(() => document.querySelector('.hrs-scroll')?.scrollLeft > 300, null, { timeout: 5000 }).then(() => true, () => false);
    const { c, q } = await open();
    await q.goto(B + '/app');
    await q.getByRole('button', { name: /demo data/i }).click();
    await q.waitForSelector('main .today-widget');
    const slow = await open({ storageState: await c.storageState() });
    // One still under way when the phone closes is nobody's failure.
    await slow.q.route(/\.css(\?|$)/, (r) => (async () => { const res = await r.fetch(); const body = await res.text(); if (body.includes('hrs-scroll')) await new Promise((k) => setTimeout(k, 800)); await r.fulfill({ response: res, body }); })().catch(() => {}));
    await slow.q.goto(B + '/app', { waitUntil: 'commit' });
    await slow.q.waitForSelector('.hrs-scroll');
    ok(await nearNow(slow.q), 'the strip opens near now, also when its styles come late');
    await slow.c.close();
    await q.evaluate(() => { const s = JSON.parse(localStorage.getItem('wcw-data-v1')); s.events = []; s.availability = []; localStorage.setItem('wcw-data-v1', JSON.stringify(s)); });
    await q.reload();
    await q.waitForSelector('main .week-strip');
    ok(await q.locator('.hrs-scroll').count() === 0, 'nothing marked: no empty strip');
    await q.getByRole('button', { name: 'Free tonight' }).tap();
    ok(await nearNow(q), 'your first marked time brings the strip in, near now');
    await c.close();
  }

  // Invite first (WCW-084): a shared space with only you asks for its people before any Pro ask.
  {
    const c2 = await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB' });
    const q = await c2.newPage();
    await q.goto(B + '/app');
    await q.getByLabel('What should we call you?').fill('Sam');
    await q.getByRole('button', { name: 'Continue' }).click();
    await q.getByRole('button', { name: 'Skip, I’ll send a free-time link instead' }).click();
    await q.getByRole('radio', { name: 'Friends' }).check({ force: true });
    await q.getByRole('button', { name: /^Create/ }).click();
    await q.waitForSelector('main .today-widget');
    ok(await q.evaluate(() => window.scrollY) === 0, 'Today opens at the top after setup, not where the long setup step was scrolled');
    const card = q.locator('[data-testid="invite-first"]');
    ok(await card.getByText('Bring your people into Friends').isVisible(), 'a space with only you asks for its people first');
    ok(await q.locator('main a[href^="/app/pro"], main .pro-lock').count() === 0, 'no Pro ask and no lock for a space nobody else is in yet');
    if (SHOTS) await q.screenshot({ path: `${SHOTS}/today-invite-first.png` });
    // WCW-090: the X closes it for this space, Undo brings it back, and closed stays closed after reload.
    await q.getByTestId('invite-first-hide').click();
    await q.waitForSelector('[data-testid="invite-first"]', { state: 'detached' });
    ok(true, 'the X folds the card away');
    await q.getByRole('button', { name: 'Undo' }).click();
    await q.waitForSelector('[data-testid="invite-first"]');
    ok(true, 'Undo brings it back');
    await q.getByTestId('invite-first-hide').click();
    await q.waitForSelector('[data-testid="invite-first"]', { state: 'detached' });
    await q.reload();
    await q.waitForSelector('main .today-widget');
    ok(await q.locator('[data-testid="invite-first"]').count() === 0, 'a closed card stays closed after reload');
    await q.evaluate(() => { const p = JSON.parse(localStorage.getItem('wcw-prefs') || '{}'); p.inviteHidden = []; localStorage.setItem('wcw-prefs', JSON.stringify(p)); });
    await q.reload();
    await q.waitForSelector('[data-testid="invite-first"]');
    await card.getByRole('link').click();
    await q.waitForURL(/tab=people/);
    await q.getByRole('textbox', { name: 'Add a person' }).fill('Alex');
    await q.keyboard.press('Enter');
    await q.goto(B + '/app');
    await q.waitForSelector('main .today-widget');
    ok(await q.locator('[data-testid="invite-first"]').count() === 0, 'the ask goes away once someone is in');
    await c2.close();
  }

  ok(errors.length === 0, `no page errors ${errors.join(' | ')}`);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
