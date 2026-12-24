// Spending by category, spend goals and the Budget page's own order (WCW-227), in a build with Pro on
// (NEXT_PUBLIC_PRO_PREVIEW=1; CI: scripts/e2e-pro.mjs). The page itself is in e2e/budget.cjs, the sums
// in src/lib/domain/budgetGoals.test.ts.
//   BASE_URL=http://localhost:3000 node e2e/spending.cjs
const { chromium, devices } = require('playwright');
const { quiet, WIDEST } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const ONLY = process.env.ONLY?.split(','); // ONLY=categories,goals while working on one part
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const text = async (l) => (await l.innerText()).replace(/\s+/g, ' ').trim();
const data = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')));

/** The sample planner on Thursday 24 December 2026, 10:00 in Prague: Home with Jamie, a budget of €1,900 and three months of costs. */
async function open(b, { lang = 'en', change, now = '2026-12-24T10:00:00+01:00', ...opts } = {}) {
  const ctx = await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB', timezoneId: 'Europe/Prague', ...opts });
  ctx.setDefaultTimeout(10000);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.clock.setFixedTime(new Date(now));
  await p.goto(B + '/app');
  await p.getByRole('button', { name: /demo data/i }).click();
  await p.waitForSelector('main .today-widget');
  if (lang !== 'en') await p.evaluate((l) => localStorage.setItem('wcw-prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('wcw-prefs') || '{}'), language: l })), lang);
  const home = await p.evaluate((src) => {
    const d = JSON.parse(localStorage.getItem('wcw-data-v1'));
    const at = d.spaces.find((x) => x.name === 'Home'), jamie = at.members.find((m) => m.id !== 'me').id;
    // A cost of `euros` in Home, split in two.
    const cost = (date, title, euros, more = {}) => d.expenses.push({ id: `t-${date}-${title}`, spaceId: at.id, title, paidBy: 'me', currency: 'EUR', totalMinor: euros * 100, date, shares: ['me', jamie].map((memberId) => ({ memberId, amountMinor: euros * 50 })), ...more });
    if (src) new Function('d', 'home', 'cost', src)(d, at.id, cost);
    localStorage.setItem('wcw-data-v1', JSON.stringify(d));
    return at.id;
  }, change);
  await p.goto(`${B}/app/budget?space=${home}`);
  await p.locator('main h1').waitFor();
  return { ctx, p, errors, home };
}

const done = async ({ ctx, errors }, tag) => { ok(!errors.length, `${tag}: no page errors ${errors.join(' | ')}`); await ctx.close(); };
const costSheet = (p) => p.getByRole('dialog').filter({ has: p.getByRole('textbox', { name: /^What for/ }) }).last();
const pressed = (group) => group.locator('[aria-pressed="true"]').allInnerTexts().then((xs) => xs.map((x) => x.trim()).join(', '));
/** The Edit button is a menu; on a phone it opens as a sheet of buttons. */
const edit = async (p, what) => { await p.getByRole('button', { name: 'Edit budget' }).tap(); await p.getByRole('dialog', { name: 'Edit' }).getByRole('button', { name: what }).tap(); };
const costs = async (p, title) => (await data(p)).expenses.filter((e) => e.title === title);

// ---------- a cost and its category ----------
async function categories(b) {
  const o = await open(b), { p } = o;
  await p.getByTestId('budget-hero').getByRole('button', { name: 'Add a cost' }).tap();
  const form = costSheet(p), what = form.getByRole('textbox', { name: /^What for/ }), amount = form.getByRole('textbox', { name: /^Amount/ });
  const category = form.getByRole('group', { name: 'Category' }), when = form.getByRole('group', { name: 'When' });
  await category.waitFor();
  ok((await category.getByRole('button').allInnerTexts()).map((x) => x.trim()).join(', ') === 'Rent, Bills, Groceries, Eating out, Other', 'the form offers the budget’s categories, and Other');
  ok(await pressed(category) === '' && await form.getByText('Read from the name, or pick one.').count() === 1, 'none is chosen for you before there is a name');

  // The name says it, the amount shows what it leaves; a tap says it better.
  await what.fill('Pizza night 36');
  ok(await pressed(category) === 'Eating out' && await form.getByText('Leaves €64 of €100 for December.').count() === 1, 'typing “Pizza night 36” puts it on Eating out and says what that leaves');
  await category.getByRole('button', { name: 'Groceries' }).tap();
  ok(await pressed(category) === 'Groceries' && await form.getByText('Leaves €224 of €400 for December.').count() === 1, 'a tap moves it to another category, and the sum with it');
  await amount.fill('300');
  ok(await form.getByText('€40 over the €400 for December.').count() === 1, 'too much for the category is said before it is saved');
  await amount.fill('36');

  // Any day, not only today; a day of another month counts there.
  ok(await pressed(when) === 'Today', 'a cost is from today until you say otherwise');
  await when.getByRole('button', { name: 'Yesterday' }).tap();
  await form.getByRole('button', { name: /^Add €36/ }).tap();
  await form.waitFor({ state: 'hidden' });
  const [pizza] = await costs(p, 'Pizza night');
  ok(pizza.category === 'groceries' && pizza.date === '2026-12-23' && pizza.totalMinor === 3600, `saved on the category and the day you picked (${pizza.category}, ${pizza.date})`);
  ok(/Groceries €176 \/ €400/.test(await text(p.getByTestId('budget-lines'))), 'and the page counts it there');

  // Left to its name: nothing is stored, so a better name later still moves it.
  await p.getByTestId('budget-hero').getByRole('button', { name: 'Add a cost' }).tap();
  await what.fill('Lidl 20');
  ok(await pressed(category) === 'Groceries', '“Lidl” is read as Groceries');
  await form.getByRole('button', { name: /^Add €20/ }).tap();
  await form.waitFor({ state: 'hidden' });
  ok((await costs(p, 'Lidl'))[0].category === undefined, 'a category that was only read from the name is not written down');

  // A cost that is there already moves the same way.
  await p.getByTestId('budget-costs').getByRole('button', { name: /^Change Lidl/ }).tap();
  ok(await pressed(category) === 'Groceries' && await pressed(when) === 'Today', 'an existing cost opens with its category and its day');
  await category.getByRole('button', { name: 'Other' }).tap();
  await form.getByRole('button', { name: /^Save €20/ }).tap();
  await form.waitFor({ state: 'hidden' });
  ok((await costs(p, 'Lidl'))[0].category === 'other' && /Other €20/.test(await text(p.getByTestId('budget-lines'))), 'and can be put under Other, whatever its name says');

  // From a category's own +: only the amount is needed.
  await p.getByRole('button', { name: 'Add a cost to Eating out' }).tap();
  ok(await pressed(category) === 'Eating out' && await what.inputValue() === '' && await what.getAttribute('placeholder') === 'Eating out', 'the + of a category opens with that category; the name may stay empty');
  await p.waitForTimeout(700);
  ok(await amount.evaluate((e) => e === document.activeElement), 'and the amount is ready to type');
  await amount.fill('12,50');
  await form.getByRole('button', { name: /^Add €12\.50/ }).tap();
  await form.waitFor({ state: 'hidden' });
  const [out] = await costs(p, 'Eating out');
  ok(out.category === 'eating' && out.totalMinor === 1250, 'a cost without a name takes the category’s');

  // Another space, another budget: its categories go with it.
  await p.getByRole('button', { name: /^Add$/ }).first().tap();
  const tiles = p.getByRole('dialog').filter({ hasText: 'Add something' });
  await tiles.waitFor();
  await p.waitForTimeout(450);
  await tiles.getByText('Costs', { exact: true }).click();
  await form.getByRole('button', { name: 'Thursday crew' }).tap();
  ok(await category.count() === 0 && await when.count() === 1, 'a space without a budget asks for no category');
  await done(o, 'categories');
}

// ---------- several categories at once ----------
async function several(b) {
  const o = await open(b), { p } = o;
  await p.getByRole('button', { name: 'Add several' }).tap();
  const sheet = p.getByRole('dialog', { name: 'Add to several categories' });
  await sheet.getByRole('heading', { name: 'Add to several categories' }).waitFor();
  const save = sheet.locator('button[type="submit"]');
  ok(await save.isDisabled() && /Groceries €140 of €400/.test(await text(sheet)), 'a row per category with what is on it so far; nothing to save yet');
  await sheet.getByRole('textbox', { name: 'Amount for Groceries' }).fill('60');
  await sheet.getByRole('textbox', { name: 'Amount for Eating out' }).fill('45,50');
  ok(/Groceries €200 of €400/.test(await text(sheet)) && await text(save) === 'Add 2 costs, €105.50', 'the rows and the button follow the typing');
  await sheet.getByRole('textbox', { name: 'Amount for Bills' }).fill('ten');
  ok(await save.isDisabled() && await sheet.getByText('Like 12,50').first().isVisible(), 'an amount that can’t be read is said at its row');
  await sheet.getByRole('textbox', { name: 'Amount for Bills' }).fill('');
  await sheet.getByRole('group', { name: 'Paid by' }).getByRole('button', { name: 'Jamie' }).tap();
  await sheet.getByRole('group', { name: 'When' }).getByRole('button', { name: 'Yesterday' }).tap();
  const before = (await data(p)).expenses.length;
  await save.tap();
  await sheet.waitFor({ state: 'hidden' });
  const all = (await data(p)).expenses, fresh = all.filter((e) => ['groceries', 'eating'].includes(e.category));
  ok(all.length === before + 2 && fresh.map((e) => `${e.title} ${e.totalMinor} ${e.date} ${e.shares.map((x) => x.amountMinor).join('+')}`).sort().join('; ') === 'Eating out 4550 2026-12-23 2275+2275; Groceries 6000 2026-12-23 3000+3000' && fresh.every((e) => e.paidBy !== 'me'), 'each amount is a cost of its own: its category, the day, who paid, shared equally');
  await p.getByText('2 costs added, €105.50').first().waitFor();
  await p.getByRole('button', { name: 'Undo' }).tap();
  ok((await data(p)).expenses.length === before, 'one Undo takes them all back');
  await done(o, 'several at once');

  // A first budget with an empty month: what was spent already comes next.
  const first = await open(b, { change: 'd.budgets = []; d.expenses = d.expenses.filter((e) => e.date < "2026-12"); d.settlements = [];' });
  await first.p.getByRole('button', { name: 'Set a budget' }).tap();
  const plan = first.p.getByRole('dialog', { name: 'Monthly budget' });
  await plan.getByRole('textbox', { name: /Amount/ }).first().fill('1200');
  await plan.getByRole('textbox', { name: /Amount/ }).nth(2).fill('400');
  await plan.getByRole('button', { name: 'Save budget' }).tap();
  const next = first.p.getByRole('dialog', { name: 'Already spent some of it?' });
  await next.getByRole('heading', { name: 'Already spent some of it?' }).waitFor();
  ok(/€0 of €400/.test(await text(next)), 'right after a first budget: what has this month cost so far?');
  if (SHOTS) { await first.p.waitForTimeout(600); await first.p.screenshot({ path: `${SHOTS}/spending-first.png` }); }
  await next.getByRole('button', { name: 'Not now' }).tap();
  await next.waitFor({ state: 'hidden' });
  ok(await first.p.getByRole('button', { name: 'Edit budget' }).count() === 1, 'and it can wait');

  // A budget taken off comes back with one tap, goals and all.
  await edit(first.p, 'Change the budget');
  for (const field of await plan.getByRole('textbox', { name: /Amount/ }).all()) await field.fill('');
  await plan.getByRole('button', { name: 'Remove budget' }).tap();
  await plan.waitFor({ state: 'hidden' });
  ok((await data(first.p)).budgets[0].monthlyMinor === 0, 'a budget can be removed');
  await first.p.getByRole('button', { name: 'Undo' }).tap();
  ok((await data(first.p)).budgets[0].monthlyMinor === 160000, 'and Undo brings it back');
  await done(first, 'first budget');
}

// ---------- what matches no category ----------
async function sorting(b) {
  const o = await open(b, { change: 'cost("2026-12-10", "Marketa", 300); cost("2026-12-12", "Zoo", 40);' }), { p } = o;
  ok(/€340 has no category yet\. Tap Other below to sort it\./.test(await text(p.getByTestId('budget-hero'))), 'the page says how much has no category, and where to sort it');
  await p.getByTestId('budget-lines').getByRole('button', { name: /^Other:/ }).tap();
  const sheet = p.getByRole('dialog', { name: 'Other' });
  const zoo = sheet.getByRole('group', { name: 'Category for Zoo' }), marketa = sheet.getByRole('group', { name: 'Category for Marketa' });
  await zoo.waitFor();
  ok(await pressed(zoo) === 'Other' && await sheet.getByRole('button', { name: /^Change Zoo, €40/ }).count() === 1, 'each of them with the categories under it');
  await marketa.getByRole('button', { name: 'Groceries' }).tap();
  ok(await pressed(marketa) === 'Groceries' && (await costs(p, 'Marketa'))[0].category === 'groceries', 'one tap sorts a cost');
  ok(/December: spent €40/.test(await text(sheet)) && await zoo.count() === 1, 'the sum follows, and the cost stays in view in case it was the wrong one');
  await marketa.getByRole('button', { name: 'Other' }).tap();
  ok((await costs(p, 'Marketa'))[0].category === 'other', 'another tap takes it back');
  await marketa.getByRole('button', { name: 'Groceries' }).tap();
  await p.keyboard.press('Escape');
  await sheet.waitFor({ state: 'hidden' });
  ok(/Groceries €440 \/ €400/.test(await text(p.getByTestId('budget-lines'))), 'and the page counts it there');
  await done(o, 'sorting');
}

(async () => {
  const b = await chromium.launch(WIDEST);
  const parts = { categories, several, sorting };
  for (const [name, part] of Object.entries(parts)) if (!ONLY || ONLY.includes(name)) await part(b);
  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
