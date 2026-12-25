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

/** Only the date is moved. With Playwright's clock what glides never arrives: rows of a list that is being arranged stay invisible. */
const startAt = (time) => {
  const Real = Date, ahead = time - Real.now();
  globalThis.Date = class extends Real {
    constructor(...given) { if (given.length) super(...given); else super(Real.now() + ahead); }
    static now() { return Real.now() + ahead; }
  };
};

/** The sample planner on Thursday 24 December 2026, 10:00 in Prague: Home with Jamie, a budget of €1,900 and three months of costs. */
async function open(b, { lang = 'en', change, now = '2026-12-24T10:00:00+01:00', ...opts } = {}) {
  const ctx = await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB', timezoneId: 'Europe/Prague', ...opts });
  ctx.setDefaultTimeout(10000);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.addInitScript(startAt, new Date(now).getTime());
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
  const category = form.getByRole('group', { name: 'Category', exact: true }), when = form.getByRole('group', { name: 'When' });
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

  // One the budget doesn't have yet, right in the form (WCW-244).
  const budget = async () => (await data(p)).budgets.find((x) => x.spaceId === o.home), lines = async () => (await budget()).categories.map((c) => c.name).join(', ');
  const own = form.getByRole('textbox', { name: 'New category' }), usual = form.getByRole('group', { name: 'New category' });
  await p.getByTestId('budget-hero').getByRole('button', { name: 'Add a cost' }).tap();
  await p.waitForTimeout(700); // the sheet puts the cursor in its first field once it stands
  await form.getByRole('button', { name: 'New category' }).tap();
  ok(await own.evaluate((e) => e === document.activeElement) && await category.count() === 0, '“New category” asks for its name where the others stood');
  ok((await usual.getByRole('button').allInnerTexts()).map((x) => x.trim()).join(', ') === 'Transport, Kids, Fun', 'with the usual ones the budget doesn’t have to tap');
  await own.fill('Garden');
  ok(await usual.count() === 0 && await form.getByText('It joins the budget with this cost.').count() === 1, 'a name of your own, and it says when the budget gets it');
  await amount.fill('30');
  if (SHOTS) { await p.waitForTimeout(600); await p.screenshot({ path: `${SHOTS}/spending-form-new.png` }); }
  ok(await lines() === 'Rent, Bills, Groceries, Eating out', 'nothing is in the budget before the cost is saved');
  await form.getByRole('button', { name: /^Add €30/ }).tap();
  await form.waitFor({ state: 'hidden' });
  const garden = (await budget()).categories.at(-1), [plants] = await costs(p, 'Garden');
  ok(garden.name === 'Garden' && garden.plannedMinor === 0 && (await budget()).monthlyMinor === 190000 && plants.category === garden.id, 'saved: the cost and its category, named the same, and the month’s total is what it was');
  await p.getByRole('button', { name: 'Undo' }).tap();
  ok(await lines() === 'Rent, Bills, Groceries, Eating out' && !(await costs(p, 'Garden')).length, 'one Undo takes back both');
  // Changing a cost offers it as well; a usual one takes one tap, and the x brings the others back.
  await p.getByTestId('budget-costs').getByRole('button', { name: /^Change Lidl/ }).tap();
  await form.getByRole('button', { name: 'New category' }).tap();
  await form.getByRole('button', { name: 'Remove New category' }).tap();
  ok(await pressed(category) === 'Other', 'the x brings back the categories as they were');
  await form.getByRole('button', { name: 'New category' }).tap();
  await usual.getByRole('button', { name: 'Kids' }).tap();
  ok(await own.inputValue() === 'Kids', 'a usual one is one tap');
  await form.getByRole('button', { name: /^Save €20/ }).tap();
  await form.waitFor({ state: 'hidden' });
  ok((await costs(p, 'Lidl'))[0].category === 'kids' && (await budget()).categories.at(-1).preset === 'kids', 'a cost that was there already moves to the new category');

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

  // A category the budget doesn't have yet, made right there (WCW-244): one of the usual ones, or your own words.
  const lines = async () => (await data(p)).budgets.find((x) => x.spaceId === o.home).categories.map((c) => `${c.name} ${c.plannedMinor}`).join(', ');
  const as = await lines(), here = () => p.evaluate(() => document.activeElement?.labels?.[0]?.textContent);
  const again = async () => { await p.getByRole('button', { name: 'Add several' }).tap(); await sheet.getByRole('group', { name: 'New category' }).waitFor(); };
  const more = sheet.getByRole('group', { name: 'New category' }), offered = async () => (await more.getByRole('button').allInnerTexts()).map((x) => x.trim()).join(', ');
  await again();
  ok(await offered() === 'Your own, Transport, Kids, Fun', `under the rows: a new category, your own or one of the usual ones the budget doesn’t have (${await offered()})`);
  await more.getByRole('button', { name: 'Kids' }).tap();
  ok(await here() === 'Amount for Kids' && await offered() === 'Your own, Transport, Fun', 'a usual one gets its row at once, with the cursor in its amount, and is not offered twice');
  await p.keyboard.type('25');
  await more.getByRole('button', { name: 'Your own' }).tap();
  ok(await here() === 'Name', 'your own asks for its name first');
  await more.getByRole('button', { name: 'Your own' }).tap();
  ok(await sheet.getByRole('textbox', { name: 'Name' }).count() === 1 && await here() === 'Name', 'one blank row at a time: a second tap goes back to it');
  await sheet.getByRole('textbox', { name: 'Amount for New category' }).fill('40');
  ok(await text(save) === 'Add 2 costs, €65', 'the button counts the new ones too');
  await save.tap();
  ok(await sheet.getByText('Give the category a name.').first().isVisible() && await here() === 'Name' && await lines() === as, 'an amount without a name: said at the name, and nothing is saved yet');
  await p.keyboard.type('Garden');
  if (SHOTS) { await p.waitForTimeout(600); await p.screenshot({ path: `${SHOTS}/spending-new-category.png` }); }
  await sheet.getByRole('textbox', { name: 'Amount for Garden' }).waitFor();
  await save.tap();
  await sheet.waitFor({ state: 'hidden' });
  ok(await lines() === `${as}, Kids 0, Garden 0` && (await data(p)).budgets.find((x) => x.spaceId === o.home).monthlyMinor === 190000, `both are in the budget now, and the month’s total is what it was (${await lines()})`);
  ok(/Kids €25/.test(await text(p.getByTestId('budget-lines'))) && /Garden €40/.test(await text(p.getByTestId('budget-lines'))), 'with their costs on them');
  await p.getByRole('button', { name: 'Undo' }).tap();
  ok(await lines() === as && (await data(p)).expenses.length === before, 'one Undo takes back the costs and the categories');

  // A name alone is enough, a wrong tap is taken back, and a usual one that is typed out is that one.
  await again();
  await more.getByRole('button', { name: 'Fun' }).tap();
  await sheet.getByRole('button', { name: 'Remove Fun' }).tap();
  ok(await offered() === 'Your own, Transport, Kids, Fun' && await save.isDisabled(), 'a row can be taken away again');
  await more.getByRole('button', { name: 'Your own' }).tap();
  await p.keyboard.type('transport');
  ok(await text(save) === 'Add 1 category', 'without an amount it is only the category');
  await save.tap();
  await sheet.waitFor({ state: 'hidden' });
  await p.getByText('1 category added').first().waitFor();
  const transport = (await data(p)).budgets.find((x) => x.spaceId === o.home).categories.at(-1);
  ok(transport.preset === 'transport' && (await data(p)).expenses.length === before, 'the budget has it, and “transport” is the usual Transport, so taxis and fuel find it by their names');

  // One that was typed by hand under a usual one's name, or is being typed right now, is that one: it isn't offered a second time.
  const put = async (...names) => { await p.evaluate(([id, xs]) => { const d = JSON.parse(localStorage.getItem('wcw-data-v1')); const x = d.budgets.find((b) => b.spaceId === id); x.categories.push(...xs.map((name) => ({ id: name, name, plannedMinor: 0 }))); localStorage.setItem('wcw-data-v1', JSON.stringify(d)); }, [o.home, names]); await p.reload(); };
  await put('fun');
  await again();
  ok(await offered() === 'Your own, Kids', `a “fun” typed by hand is the usual Fun (${await offered()})`);
  await more.getByRole('button', { name: 'Your own' }).tap();
  await p.keyboard.type('kids');
  ok(await offered() === 'Your own' && await text(save) === 'Add 1 category', 'and one that is being typed leaves the choice at once');
  await p.keyboard.press('Escape');
  await sheet.waitFor({ state: 'hidden' });

  // Eight is the most.
  await put('A', 'B');
  await p.getByRole('button', { name: 'Add several' }).tap();
  await sheet.getByText('A budget holds up to 8 categories. Change them under Edit.').waitFor();
  ok(await more.count() === 0, 'with eight there it says that this is the most, and where to change one');
  await p.keyboard.press('Escape');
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
  ok(/what December has cost so far\. Each amount is shared equally\./.test(await text(next)), 'and it says that these amounts are split, as they change who owes what');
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
  // Where none of them fits: a new one, there and then (WCW-244).
  await p.getByTestId('budget-lines').getByRole('button', { name: /^Other:/ }).tap();
  await zoo.waitFor();
  await sheet.getByRole('button', { name: 'New category' }).tap();
  const called = sheet.getByRole('textbox', { name: 'New category' }), had = (await data(p)).budgets.find((x) => x.spaceId === o.home).categories.length;
  await called.fill('groceries');
  ok(await sheet.getByText('The budget has this one already.').isVisible() && await sheet.getByRole('button', { name: 'Add', exact: true }).isDisabled(), 'a name the budget has: it says so');
  await p.keyboard.press('Enter');
  ok(await called.inputValue() === 'groceries' && (await data(p)).budgets.find((x) => x.spaceId === o.home).categories.length === had, 'and stays open, instead of closing as if it had been added');
  await called.fill('Days out');
  await sheet.getByRole('button', { name: 'Add', exact: true }).tap();
  await zoo.getByRole('button', { name: 'Days out' }).tap();
  const fresh = (await data(p)).budgets.find((x) => x.spaceId === o.home).categories.at(-1);
  ok(fresh.name === 'Days out' && await pressed(zoo) === 'Days out' && (await costs(p, 'Zoo'))[0].category === fresh.id, 'a new category stands with the others at once, and the cost goes on it');
  await p.keyboard.press('Escape');
  await done(o, 'sorting');
}

// ---------- spend goals ----------
/** July to December: groceries €210, 330, 250, 320, 320 and €140 so far; eating out €90, 60, 130, 80, 110 and €40 so far. */
const HALF_A_YEAR = `
  for (const [month, food, out] of [['2026-07', 210, 90], ['2026-08', 330, 60], ['2026-09', 250, 130]]) { cost(month + '-01', 'Rent', 1200); cost(month + '-12', 'Groceries', food); cost(month + '-20', 'Pizza', out); }
  cost('2026-10-20', 'Pizza', 80); cost('2026-11-20', 'Pizza', 110); cost('2026-12-06', 'Pizza', 40);`;
const goalsOf = async (p) => (await data(p)).budgets[0].goals?.map((g) => `${g.line ?? 'month'} ${g.capMinor / 100}`).join(', ');

async function goals(b) {
  const o = await open(b, { change: HALF_A_YEAR }), { p } = o;
  const card = p.getByTestId('budget-goals');
  // Nothing to look at yet: where a goal would help, one tap each.
  ok(await p.getByRole('heading', { level: 2, name: 'Spend goals' }).count() === 1 && /Groceries under €270 usually €297 Eating out under €95 usually €107/.test(await text(card)), `no goal yet: two to start with, a little under what is usual (${await text(card)})`);
  await card.getByRole('button', { name: /^Groceries under €270/ }).tap();
  ok(await goalsOf(p) === 'groceries 270' && /Groceries €140 \/ €270 On track, €130 left/.test(await text(card)), 'one tap sets it, and it says how the month is going');
  await p.getByRole('button', { name: 'Undo' }).tap();
  ok(!await goalsOf(p) && await card.getByRole('button', { name: /^Groceries under €270/ }).count() === 1, 'Undo takes it off again');
  await card.getByRole('button', { name: /^Groceries under €270/ }).tap();

  // Your own: the graph and its sentence follow the amount while you choose it.
  await p.getByRole('button', { name: 'Add a goal' }).tap();
  const form = p.getByRole('dialog', { name: 'New spend goal' }), amount = form.getByRole('textbox', { name: /^Stay under/ });
  await form.getByRole('group', { name: 'Goal for' }).getByRole('button', { name: 'Eating out' }).tap();
  ok((await form.getByRole('group', { name: 'Ideas' }).getByRole('button').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim()).join('; ') === 'A little less €95; As usual €110; As planned €100; Your best month €60', 'amounts to choose from: a little less, the usual, the plan, the best month');
  await amount.fill('100');
  ok(await form.getByText('Under it in 3 of the last 5 months').count() === 1, '€100 for eating out: three of the last five months stayed under it');
  await form.getByRole('button', { name: /^A little less/ }).tap();
  ok(await amount.inputValue() === '95' && await form.getByText('Under it in 3 of the last 5 months').count() === 1, 'a suggestion fills the amount in');
  await amount.fill('70');
  ok(await form.getByText('Under it in 1 of the last 5 months').count() === 1, 'and a tighter one would have held once');
  await amount.fill('100');
  if (SHOTS) { await p.waitForTimeout(600); await p.screenshot({ path: `${SHOTS}/spending-goal-form.png` }); }
  await form.getByRole('button', { name: 'Set goal' }).tap();
  await form.waitFor({ state: 'hidden' });
  ok(await goalsOf(p) === 'groceries 270, eating 100' && /2 of 2 on track/.test(await text(card)), 'saved, and counted: 2 of 2 on track');
  ok(await card.getByRole('button', { name: /^Eating out: €40 \/ €100, On track/ }).locator('.goal-bar').count() === 6, 'six months beside each goal');

  // A goal opens: this month against the goal and a usual month, then the months.
  await card.getByRole('button', { name: /^Eating out:/ }).tap();
  const goal = p.getByRole('dialog', { name: 'Eating out' });
  ok(/December: spent €40 of €100 On track, €60 left/.test(await text(goal)) && /Under it in 3 of the last 5 months/.test(await text(goal)), 'a goal says where the month stands and how the earlier ones did');
  ok(await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-tips') || '{}').tried?.includes('budget-goal')), 'and whoever has opened one needs no tip about it');
  const chart = goal.locator('.budget-pace[role="img"]');
  ok(/€100 goal/.test(await text(goal)) && /a usual month/.test(await text(goal)) && await chart.locator('.budget-pace-before').count() === 1, 'its graph: this month against the goal, with a usual month behind it');
  ok(await goal.getByRole('group', { name: 'Month by month' }).getByRole('button').count() === 6, 'and a bar for each month');
  await p.waitForTimeout(500);
  await goal.getByRole('button', { name: /^November/ }).tap();
  ok(/November: spent €110 of €100 €10 over the goal/.test(await text(goal)), 'a tap on a month tells how that one went');
  await goal.getByRole('button', { name: /^December/ }).tap();

  // Spending from there, until it is over.
  await goal.getByRole('button', { name: 'Add a cost to Eating out' }).tap();
  const cost = costSheet(p);
  await cost.getByRole('textbox', { name: /^Amount/ }).fill('75');
  await cost.getByRole('button', { name: /^Add €75/ }).tap();
  await cost.waitFor({ state: 'hidden' });
  ok(/1 of 2 on track/.test(await text(card)) && /Eating out €115 \/ €100 €15 over the goal/.test(await text(card)), 'over the goal: said in words, not only in a colour');

  // Changed, then removed and brought back.
  await card.getByRole('button', { name: /^Eating out:/ }).tap();
  await goal.getByRole('button', { name: 'Change goal' }).tap();
  const change = p.getByRole('dialog', { name: 'Change the goal' });
  ok(await change.getByRole('textbox', { name: /^Stay under/ }).inputValue() === '100', 'changing it starts from what it is');
  await change.getByRole('textbox', { name: /^Stay under/ }).fill('150');
  await change.getByRole('button', { name: 'Save goal' }).tap();
  await change.waitFor({ state: 'hidden' });
  ok(await goalsOf(p) === 'groceries 270, eating 150' && /2 of 2 on track/.test(await text(card)), 'a goal can be changed');
  await card.getByRole('button', { name: /^Eating out:/ }).tap();
  await goal.getByRole('button', { name: 'Remove goal' }).tap();
  await goal.waitFor({ state: 'hidden' });
  ok(await goalsOf(p) === 'groceries 270', 'and removed');
  await p.getByRole('button', { name: 'Undo' }).tap();
  ok(await goalsOf(p) === 'groceries 270, eating 150', 'and Undo brings it back');

  // The whole month, from the Edit menu; it comes first.
  await edit(p, 'Add a spend goal');
  await form.getByRole('group', { name: 'Goal for' }).getByRole('button', { name: 'Whole month' }).tap();
  await form.getByRole('textbox', { name: /^Stay under/ }).fill('1700');
  await form.getByRole('button', { name: 'Set goal' }).tap();
  await form.waitFor({ state: 'hidden' });
  ok((await card.getByRole('listitem').allInnerTexts())[0].includes('Whole month') && /3 of 3 on track/.test(await text(card)), 'a goal for the whole month comes first');
  if (SHOTS) { await p.waitForTimeout(400); await card.screenshot({ path: `${SHOTS}/spending-goals.png` }); }

  // The month before: kept or not.
  await p.getByTestId('budget-hero').getByRole('button', { name: 'Earlier month' }).tap();
  await p.getByRole('heading', { level: 2, name: 'Spend goals · November' }).waitFor();
  ok(/1 of 3 kept/.test(await text(card)) && /Eating out €110 \/ €150 Kept, €40 under/.test(await text(card)) && await p.getByRole('button', { name: 'Add a goal' }).count() === 0, `a finished month: which goals held (${await text(card)})`);
  await done(o, 'goals');
}

// ---------- the page as you want it ----------
const shown = (p) => p.evaluate(() => [...document.querySelectorAll('.budget-parts > *')].map((e) => /budget-(?:part-)?(\w+)/.exec(e.className)[1]).join(' '));
async function arranging(b) {
  const o = await open(b, { change: `${HALF_A_YEAR} cost('2026-12-12', 'Zoo', 400);` }), { p } = o;
  ok(await shown(p) === 'hero lines goals months days people costs', `the usual order (${await shown(p)})`);
  await edit(p, 'Arrange this page');
  const heading = p.getByRole('heading', { level: 1, name: 'Arrange this page' });
  await heading.waitFor();
  const on = p.getByRole('list', { name: 'On this page, in order' }), grips = on.locator('[data-astryx-list-reorder]');
  const order = () => on.locator('> li[data-astryx-item-key]').evaluateAll((els) => els.map((e) => e.getAttribute('data-astryx-item-key')).join(' '));
  ok(await order() === 'lines goals months days people costs' && await p.getByText('The month stays on top.', { exact: false }).count() === 1, 'every card can move; the month stays on top');
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/spending-arrange.png` });
  // By its handle, with the mouse here and a finger on a phone.
  const [from, to] = [await grips.nth(1).boundingBox(), await grips.nth(0).boundingBox()];
  await p.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await p.mouse.down();
  for (let i = 1; i <= 8; i++) await p.mouse.move(from.x + from.width / 2, from.y + from.height / 2 - ((from.y - to.y + 20) * i) / 8);
  await p.mouse.up();
  await p.waitForTimeout(150);
  ok(await order() === 'goals lines months days people costs', 'drag moves a card up');
  await p.getByRole('button', { name: 'Remove When you spend' }).tap();
  await p.waitForTimeout(700); // the row folds away
  ok(await order() === 'goals lines months people costs' && await p.getByRole('list', { name: 'Not on this page' }).getByText('When you spend').count() === 1, 'one can come off, and waits below');
  await p.getByRole('button', { name: 'Done', exact: true }).tap();
  await p.getByTestId('budget-hero').waitFor();
  ok(await shown(p) === 'hero goals lines months people costs', 'the page follows');
  await p.reload();
  await p.getByTestId('budget-hero').waitFor();
  ok(await shown(p) === 'hero goals lines months people costs' && (await data(p)).budgets[0].categories.length === 4, 'and stays that way, on this device only');

  // The way back is also at the foot of the page.
  await p.getByRole('button', { name: 'Arrange this page' }).tap();
  await p.getByRole('button', { name: 'Remove Spend goals' }).tap();
  await p.waitForTimeout(700);
  await p.getByRole('button', { name: 'Done', exact: true }).tap();
  ok(!/goals/.test(await shown(p)), 'the goals can come off too');
  // Asking for a goal brings their card back: otherwise it would seem to do nothing.
  await edit(p, 'Add a spend goal');
  const form = p.getByRole('dialog', { name: 'New spend goal' });
  await form.getByRole('textbox', { name: /^Stay under/ }).fill('250');
  await form.getByRole('button', { name: 'Set goal' }).tap();
  await form.waitFor({ state: 'hidden' });
  const row = p.getByTestId('budget-goals').getByRole('button', { name: /^Groceries:/ });
  await row.waitFor();
  await p.waitForTimeout(700);
  const box = await row.boundingBox(), { height } = p.viewportSize();
  ok(await shown(p) === 'hero lines months people costs goals' && box.y > 0 && box.y + box.height < height, `a new goal brings its card back, and into view (${await shown(p)}; ${Math.round(box.y)} to ${Math.round(box.y + box.height)} of ${height} px)`);

  // What has no category is sorted in "Where it goes": without that card nothing sends you there.
  ok(/€400 has no category yet\. Tap Other below/.test(await text(p.getByTestId('budget-hero'))), 'a cost without a category is pointed out');
  await p.getByRole('button', { name: 'Arrange this page' }).tap();
  await p.getByRole('button', { name: 'Remove Where it goes' }).tap();
  await p.waitForTimeout(700);
  await p.getByRole('button', { name: 'Done', exact: true }).tap();
  ok(!/Other below/.test(await text(p.getByTestId('budget-hero'))), 'but not once the card where you would sort it is off the page');

  await p.getByRole('button', { name: 'Arrange this page' }).tap();
  await p.getByRole('button', { name: 'Use the suggested order' }).tap();
  await p.getByRole('button', { name: 'Done', exact: true }).tap();
  ok(await shown(p) === 'hero lines goals months days people costs', 'and one tap brings the usual order back');
  await done(o, 'arranging');
}

// ---------- the bar you tap stays under your finger ----------
async function steady(b) {
  const o = await open(b, { change: HALF_A_YEAR }), { p } = o;
  await p.addStyleTag({ content: '* { overflow-anchor: none !important; }' }); // not every phone's browser holds the place by itself
  const chart = p.getByTestId('budget-months').locator('.month-bars'), bars = chart.locator('.month-bar'), moved = []; // the chart, as a bar gives under the finger
  await p.evaluate(() => { const c = document.querySelector('[data-testid="budget-months"]').getBoundingClientRect(); window.scrollBy(0, c.top - 200); });
  for (const i of [3, 0, 5, 2]) {
    const was = (await chart.boundingBox()).y;
    await bars.nth(i).tap();
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="budget-months"] .month-bar')[n].getAttribute('aria-pressed') === 'true', i);
    moved.push(Math.round((await chart.boundingBox()).y - was));
  }
  ok(moved.every((y) => Math.abs(y) <= 1), `another month leaves the bars where they are (${moved.join(', ')} px)`);
  ok(await p.getByTestId('budget-goals').count() === 1, 'the start of a first goal stays, whichever month is open');
  await done(o, 'steady');
}

// ---------- the smallest phone, every language ----------
/** On the sheet that is open, or else on the page: words that are cut and words that stand outside the screen. Only a row made to scroll sideways may run on. */
const misfits = () => {
  const at = [...document.querySelectorAll('dialog[open]')].pop() ?? document.querySelector('main'), wrong = [];
  const slides = (e) => { for (let x = e.parentElement; x && x !== at; x = x.parentElement) if (x.scrollWidth > x.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(x).overflowX)) return true; return false; };
  for (const e of at.querySelectorAll('*')) {
    if (e.children.length || !e.textContent.trim() || !e.getClientRects().length || e.closest('svg, .sr-only, .roll, [aria-hidden="true"]') || slides(e)) continue;
    const { left, right } = e.getBoundingClientRect();
    if (e.clientWidth > 1 && e.scrollWidth > e.clientWidth + 1) wrong.push(`cut: ${e.textContent.trim()}`);
    else if (left < 0 || right > innerWidth + 0.5) wrong.push(`outside: ${e.textContent.trim()}`);
  }
  // A headline with rolling digits is drawn in pieces: its own box says if they all have room.
  for (const e of at.querySelectorAll('h1, h2, h3, .astryx-text')) if (e.querySelector('.roll') && e.clientWidth && e.scrollWidth > e.clientWidth + 1) wrong.push(`cut: ${e.querySelector('.sr-only').textContent}`);
  if (document.documentElement.scrollWidth > innerWidth) wrong.push(`the page is ${document.documentElement.scrollWidth} px wide`);
  return wrong;
};

async function fits(b) {
  const setUp = `${HALF_A_YEAR} cost('2026-12-12', 'Zoo', 1240); d.budgets[0].goals = [{ id: 'g0', capMinor: 170000 }, { id: 'g1', line: 'groceries', capMinor: 27000 }, { id: 'g2', line: 'eating', capMinor: 3500 }];`;
  await Promise.all(['en', 'cs', 'pl', 'uk', 'bg'].map(async (lang) => {
    const o = await open(b, { lang, change: setUp, viewport: { width: 320, height: 640 }, colorScheme: 'dark' }), { p } = o, wrong = [], looked = [];
    const said = lang === 'en' ? {} : require(`../src/lib/i18n/messages/${lang}.json`), say = (en) => said[en] ?? en;
    const button = (en, at = p) => at.getByRole('button', { name: say(en), exact: true }).first();
    // Waits for the sheet itself: on a slow machine it needs longer than the pause that lets it come to rest.
    // The picture is of the screen, not of the full page: until the next page load, Chromium 153 stops counting as a phone after a full-page one, and Edit would open the computer's menu.
    const look = async (name, isSheet = true) => {
      if (isSheet) await p.locator('dialog[open]').last().waitFor();
      await p.waitForTimeout(450);
      looked.push(name);
      wrong.push(...(await p.evaluate(misfits)).map((x) => `${name}, ${x}`));
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/spending-320-${name.replace(/\W+/g, '-')}-${lang}.png` });
    };
    const shut = async () => { await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.querySelector('dialog[open]')); };

    await p.locator('.goal-row').first().waitFor();
    await look('page', false);
    const rows = await p.locator('.goal-row').evaluateAll((els) => els.map((e) => [e.querySelector('.budget-note').getBoundingClientRect().height, e.getBoundingClientRect().height].map(Math.round).join(' of ')));
    await button('Edit budget').tap();
    await look('Edit menu');
    await button('Add a spend goal').tap();
    await p.locator('dialog[open] input').last().fill('1100');
    await look('goal form');
    await shut();
    await p.locator('.goal-row').first().tap();
    await look('goal');
    await shut();
    await button('Add several').tap();
    const amounts = p.locator('dialog[open] input[inputmode="decimal"]');
    await amounts.first().waitFor();
    for (const field of await amounts.all()) await field.fill('1240,50');
    await look('add several');
    await button('Transport', p.locator('dialog[open]').last()).tap();
    await p.locator('dialog[open] input:focus').fill('1240,50');
    await button('Your own', p.locator('dialog[open]').last()).tap();
    await p.locator('dialog[open] input:focus').fill('Garden');
    await look('add several to new ones');
    await shut();
    await button('Add a cost', p.getByTestId('budget-hero')).tap();
    await costSheet(p).or(p.locator('dialog[open]')).last().locator('input').first().fill('Pizza 1240');
    await look('add a cost');
    await button('New category', p.locator('dialog[open]').last()).tap();
    await look('add a cost to a new one');
    await shut();
    await p.getByTestId('budget-lines').getByRole('button', { name: new RegExp(`^${say('Other')}:`) }).tap();
    await look('sort');
    await button('New category', p.locator('dialog[open]').last()).tap();
    await look('sort into a new one');
    await shut();
    await button('Arrange this page').tap();
    await p.waitForFunction(() => !document.querySelector('.budget-parts'));
    await look('arrange', false);
    ok(!wrong.length, `${lang}: nothing is cut or outside a 320 px screen on ${looked.join(', ')} (goal rows ${rows.join(', ')} px) ${wrong.join(' | ')}`);
    await done(o, `${lang} 320 px`);
  }));
}

(async () => {
  const b = await chromium.launch(WIDEST);
  const parts = { categories, several, sorting, goals, arranging, steady, fits };
  for (const [name, part] of Object.entries(parts)) if (!ONLY || ONLY.includes(name)) await part(b);
  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
