// Empty Today sections (WCW-088): a compact row you type into, not a big empty box.
// Type "milk, eggs" and press Return: both land on the list, with Undo.
//   BASE_URL=http://localhost:3000 node e2e/today-empty.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

(async () => {
  const b = await chromium.launch();
  const ctx = await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB' });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(B + '/app');
  await p.getByRole('button', { name: /demo data/i }).click();
  await p.waitForSelector('main .today-widget');
  // Empty the lists so Today shows its empty states. Nobody else is in the spaces yet: with somebody there, what is
  // added moves to "Today together" at once (WCW-261, day-together.cjs).
  await p.evaluate(() => { const k = 'wcw-data-v1'; const s = JSON.parse(localStorage.getItem(k)); s.tasks = []; s.shopping = []; s.polls = []; s.expenses = []; s.events = []; s.availability = s.availability.filter((a) => a.memberId === 'me'); for (const x of s.spaces) x.members = x.members.filter((m) => m.id === 'me'); localStorage.setItem(k, JSON.stringify(s)); });
  await p.reload();
  await p.waitForSelector('main .today-widget');

  const hollow = await p.evaluate(() => [...document.querySelectorAll('main .today-widget')]
    .filter((w) => getComputedStyle(w).display !== 'none' && w.getBoundingClientRect().height === 0).map((w) => w.dataset.widget));
  ok(hollow.length === 0, `a card with nothing to show (Balances, no costs) leaves no empty slot ${JSON.stringify(hollow)}`);

  const shop = p.locator('.today-widget[data-widget="shopping"]');
  const box = shop.locator('.quick-add');
  ok(await box.isVisible(), 'an empty Shopping card is one row to type into');
  const h = (await box.boundingBox()).height;
  ok(h < 80, `the row is compact (${Math.round(h)} px)`);
  await shop.getByRole('textbox', { name: 'Add to the list' }).fill('milk, eggs');
  await p.keyboard.press('Enter');
  await shop.getByText('Milk', { exact: true }).waitFor({ timeout: 3000 });
  ok(await shop.getByText('Eggs', { exact: true }).isVisible(), 'Return adds both items to the list');
  await p.getByRole('button', { name: 'Undo' }).click();
  await shop.locator('.quick-add').waitFor({ timeout: 3000 });
  ok(true, 'Undo takes them back off');

  // One-tap ideas (WCW-092): this space's usual buys come first; a tap adds it.
  const often = shop.getByRole('group', { name: 'Often bought' });
  ok(await often.isVisible(), 'an empty list offers things this space often buys');
  const first = often.getByRole('button').first();
  const pick = (await first.textContent()).trim();
  ok(['Bananas', 'Eggs'].includes(pick), `what this space buys most comes first (${pick})`);
  ok((await first.boundingBox()).height >= 40, 'idea chips are a comfortable 40 px tap');
  await first.click();
  await shop.getByText(pick, { exact: true }).waitFor({ timeout: 3000 });
  ok(true, 'one tap puts it on the list');
  ok(!(await shop.getByRole('group', { name: 'Often bought' }).getByRole('button', { name: pick, exact: true }).count()), 'and it is no longer offered');
  await p.getByRole('button', { name: 'Undo' }).last().click();
  await shop.locator('.quick-add').waitFor({ timeout: 3000 });

  const chores = p.locator('.today-widget[data-widget="chores"]');
  ok(await chores.getByRole('group', { name: 'Ideas' }).getByRole('button').count() > 0, 'an empty Chores card offers chores with a repeat');
  await chores.getByRole('textbox', { name: 'Add a chore' }).fill('Bins every Tue');
  await chores.getByRole('button', { name: 'Add', exact: true }).click();
  await chores.getByText('Bins', { exact: true }).waitFor({ timeout: 3000 });
  ok(true, 'a chore typed as one line is added');

  // Timeline (WCW-069 step 11): one small row of your buttons marks today; a tapped day opens a bubble.
  await p.evaluate(() => { const k = 'wcw-data-v1'; const s = JSON.parse(localStorage.getItem(k)); s.availability = s.availability.filter((a) => a.memberId !== 'me'); localStorage.setItem(k, JSON.stringify(s)); localStorage.removeItem('wcw-stamp-uses-v1'); });
  await p.reload(); await p.waitForSelector('main .today-widget');
  const tl = p.locator('.today-widget[data-widget="shifts"]');
  const marks = tl.getByRole('group', { name: 'Mark today' });
  const mbox = await marks.boundingBox();
  ok(mbox.height < 56, `your buttons are one small row (${Math.round(mbox.height)} px)`);
  const firstMark = (await marks.locator('button:not([hidden])').first().innerText()).trim();
  ok(firstMark === 'Free tonight', `a new person's row starts with an everyday idea (${firstMark})`);
  ok(!(await tl.locator('.hrs').count()), 'an empty Timeline leaves out the empty hour ruler');
  await marks.getByRole('button', { name: 'Gym' }).click();
  await tl.locator('.week-day').first().locator('.week-busy, .week-cell').first().waitFor();
  await p.waitForFunction(() => document.querySelector('.week-day')?.classList.contains('week-busy'));
  ok(true, 'Gym marks today at once');
  await p.getByRole('button', { name: 'Undo' }).last().click();
  await p.waitForFunction(() => document.querySelector('.week-day')?.classList.contains('week-unknown'));
  ok(true, 'Undo takes it back off');
  // Tap a day: a bubble grows out of it; a button there marks that day, and the bubble goes.
  await tl.locator('.week-day-btn').nth(2).click();
  const bubble = p.getByRole('dialog').filter({ has: p.locator('.day-bubble-grid') });
  await bubble.waitFor();
  const bb = await bubble.boundingBox();
  const vh = p.viewportSize().height;
  ok(bb.height <= vh * 0.6, `the day bubble is about half the screen (${Math.round(bb.height)} of ${vh} px)`);
  await bubble.locator('.tl-mark', { hasText: 'Work' }).click();
  await bubble.waitFor({ state: 'detached', timeout: 3000 });
  await p.waitForFunction(() => document.querySelectorAll('.week-day')[2]?.classList.contains('week-busy'));
  ok(true, 'Work from the bubble marks that day, and the bubble closes');
  ok(await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-stamps') || '[]').some((s) => s.name === 'Work')), 'a used idea becomes one of your buttons in Paint');
  await p.reload(); await p.waitForSelector('main .today-widget');
  const lead = (await tl.getByRole('group', { name: 'Mark today' }).locator('button:not([hidden])').first().innerText()).trim();
  ok(lead === 'Work', `your most recent button leads the row (${lead})`);
  await tl.locator('.week-day-btn').nth(4).click();
  await bubble.waitFor();
  await p.keyboard.press('Escape');
  await bubble.waitFor({ state: 'detached', timeout: 3000 });
  ok(true, 'Escape closes the bubble');
  // Back to an empty week for the checks below.
  await p.evaluate(() => { const k = 'wcw-data-v1'; const s = JSON.parse(localStorage.getItem(k)); s.availability = s.availability.filter((a) => a.memberId !== 'me'); localStorage.setItem(k, JSON.stringify(s)); });
  await p.reload(); await p.waitForSelector('main .today-widget');

  // Suggestions make sense (Plamen 2026-12-16): whole chips only, and no line repeats a chip under it.
  const sense = await p.evaluate(() => {
    const cut = []; const twice = [];
    for (const row of document.querySelectorAll('main .idea-rows')) {
      const r = row.getBoundingClientRect();
      for (const b of row.querySelectorAll('button, a')) {
        if (b.closest('[hidden]')) continue;
        const x = b.getBoundingClientRect();
        if (x.right > r.right + 1 || x.right > innerWidth || b.scrollWidth > b.clientWidth + 1) cut.push(b.textContent.trim());
      }
      const card = row.closest('.today-widget');
      const ph = [...(card?.querySelectorAll('input') ?? [])].map((i) => i.placeholder.toLowerCase());
      for (const b of row.querySelectorAll('button')) {
        const t = b.textContent.trim().toLowerCase().split(' · ')[0];
        if (!b.closest('[hidden]') && ph.some((x) => x.split(/,\s*/).includes(t))) twice.push(t);
      }
    }
    return { cut, twice };
  });
  ok(sense.cut.length === 0, `no idea chip is cut at the edge ${JSON.stringify(sense.cut)}`);
  ok(sense.twice.length === 0, `no placeholder says a chip again ${JSON.stringify(sense.twice)}`);

  const up = p.locator('.today-widget[data-widget="upcoming"]');
  const plan = up.getByRole('group', { name: 'Ideas for a plan' }).getByRole('button').first();
  const idea = (await plan.textContent()).trim();
  ok(/ · /.test(idea), `a plan idea carries its day and time (${idea})`);
  await plan.click();
  const sheet = p.getByRole('dialog');
  await sheet.waitFor({ timeout: 3000 });
  const typed = await sheet.getByRole('textbox').first().inputValue();
  // The chip says the time by the clock of the app, the line in the English that Add reads (WCW-252).
  ok(typed.replace(/ \S+$/, '') === idea.replace(' · ', ' ').replace(/ \d\S*( [AP]M)?$/i, ''), `the plan sheet opens with the idea read in (${typed})`);
  await p.keyboard.press('Escape');

  // In Czech the ideas are Czech too, not English chips on a Czech screen.
  await p.evaluate(() => { const k = 'wcw-prefs'; const v = JSON.parse(localStorage.getItem(k) || '{}'); localStorage.setItem(k, JSON.stringify({ ...v, language: 'cs' })); });
  await p.reload(); await p.waitForSelector('main .today-widget');
  await p.waitForTimeout(600);
  const cs = require('../src/lib/i18n/messages/cs.json');
  const STOCK = ['Pay the bills', 'Book the dentist', 'Fix the tap', 'Renew the insurance', 'Meter reading', 'Book a table', 'Book a holiday', 'Buy a present', 'Call the landlord', 'Sign the school form', 'Pick a date', 'Send the photos'];
  const todo = p.locator('.today-widget[data-widget="tasks"] .idea-rows button');
  const cz = (await todo.allInnerTexts()).map((t) => t.trim());
  ok(cz.some((t) => STOCK.some((k) => cs[k] === t)) && !cz.some((t) => STOCK.includes(t)), `Czech to-do ideas read in Czech (${cz.join(' / ')})`);
  const czPick = cz.find((t) => STOCK.some((k) => cs[k] === t));
  await todo.filter({ hasText: czPick }).first().click();
  await p.locator('.today-widget[data-widget="tasks"]').getByText(czPick, { exact: true }).waitFor({ timeout: 3000 });
  ok(true, `a tap adds the to-do under its Czech name (${czPick})`);

  ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
