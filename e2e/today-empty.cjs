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
  // Empty the lists so Today shows its empty states.
  await p.evaluate(() => { const k = 'wcw-data-v1'; const s = JSON.parse(localStorage.getItem(k)); s.tasks = []; s.shopping = []; s.polls = []; s.expenses = []; s.events = []; localStorage.setItem(k, JSON.stringify(s)); });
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

  // An empty Timeline: tap the pattern you work and the weeks fill in (WCW-092).
  await p.evaluate(() => { const k = 'wcw-data-v1'; const s = JSON.parse(localStorage.getItem(k)); s.availability = s.availability.filter((a) => a.memberId !== 'me'); localStorage.setItem(k, JSON.stringify(s)); });
  await p.reload(); await p.waitForSelector('main .today-widget');
  const tl = p.locator('.today-widget[data-widget="shifts"]');
  await tl.getByRole('group', { name: 'Your work pattern' }).getByRole('button', { name: /Office hours/ }).click();
  await tl.locator('.week-day.week-busy').first().waitFor({ timeout: 3000 });
  ok(await tl.locator('.week-day.week-unknown').count() === 0, 'one tap on Office hours fills the whole week');
  ok(!(await tl.getByRole('group', { name: 'Your work pattern' }).count()), 'and the pattern chips step aside');
  await p.getByRole('button', { name: 'Undo' }).last().click();
  await tl.getByRole('group', { name: 'Your work pattern' }).waitFor({ timeout: 3000 });
  ok(true, 'Undo empties the week again');

  const up = p.locator('.today-widget[data-widget="upcoming"]');
  const plan = up.getByRole('group', { name: 'Ideas for a plan' }).getByRole('button').first();
  const idea = (await plan.textContent()).trim();
  ok(/ · /.test(idea), `a plan idea carries its day and time (${idea})`);
  await plan.click();
  const sheet = p.getByRole('dialog');
  await sheet.waitFor({ timeout: 3000 });
  const typed = await sheet.getByRole('textbox').first().inputValue();
  ok(typed === idea.replace(' · ', ' '), `the plan sheet opens with the idea read in (${typed})`);
  await p.keyboard.press('Escape');

  ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
