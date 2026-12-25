// Change what was saved (WCW-069): a plan, a cost and a grocery item open their form
// again from Edit in their menu, come back filled in, and save in place with Undo.
//   BASE_URL=http://localhost:3000 node e2e/edit.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const fs = require('node:fs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR || 'docs/screenshots';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const data = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1') || '{}'));

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch();
  const ctx = await quiet(b, { ...devices['Pixel 7'] });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const menu = p.getByRole('menu');
  const sheet = (name) => p.getByRole('dialog').filter({ has: p.getByRole('heading', { name }) });

  await p.goto(B + '/app');
  await p.click('text=Try it with demo data');
  await p.getByRole('link', { name: /Spaces/ }).first().waitFor();
  const home = (await data(p)).spaces.find((s) => s.name === 'Home').id;

  // A plan: Edit opens it filled in; a new name and the Evening chip save onto the same plan.
  const ev = (await data(p)).events.find((e) => !e.allDay);
  const d = new Date(ev.start);
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  await p.goto(`${B}/app/calendar?date=${iso}`);
  const evRow = p.getByRole('listitem').filter({ hasText: ev.title }).first();
  await evRow.getByRole('button', { name: `More for ${ev.title}` }).click();
  await menu.getByRole('menuitem', { name: 'Edit' }).click();
  const plan = sheet('Change plan');
  await plan.waitFor();
  ok((await plan.getByRole('textbox', { name: 'What' }).inputValue()) === ev.title, 'Edit opens the plan with its name');
  ok(!(await plan.getByRole('group', { name: 'Space' }).count()), 'a saved plan keeps its space (no Space chips)');
  await plan.getByRole('textbox', { name: 'What' }).fill('Movie night fri');
  ok(!(await plan.getByRole('button', { name: /, from “fri”/ }).count()), 'a saved plan’s name is not read for days');
  await plan.getByRole('group', { name: 'Quick times' }).getByRole('button', { name: 'Evening' }).click();
  await p.screenshot({ path: `${SHOTS}/wcw-069-edit-plan.png` });
  await plan.getByRole('button', { name: 'Save' }).click();
  await p.waitForTimeout(600);
  const ev2 = (await data(p)).events.find((e) => e.id === ev.id);
  ok(ev2 && ev2.title === 'Movie night fri' && new Date(ev2.start).getHours() === 19 && new Date(ev2.start).getDate() === d.getDate(), 'saved in place: same id and day, new name, 19:00');

  // A cost: comes back with its amount and split; a new amount replaces it (one cost, not two).
  await p.goto(`${B}/app/space?id=${home}&tab=money`);
  const before = (await data(p)).expenses.filter((e) => e.spaceId === home);
  const cost = before[0];
  await p.getByRole('button', { name: `More for ${cost.title}` }).first().click();
  await menu.getByRole('menuitem', { name: 'Edit' }).click();
  const money = sheet('Change cost');
  await money.waitFor();
  ok((await money.getByRole('textbox', { name: 'What for' }).inputValue()) === cost.title, 'Edit opens the cost with its name');
  ok(Math.round(parseFloat((await money.getByRole('textbox', { name: /Amount|Bill total/ }).inputValue()) || '0') * 100) === cost.totalMinor || cost.shares.some((x) => x.amountMinor !== cost.shares[0].amountMinor), 'and its amount');
  await money.getByRole('button', { name: 'Equally' }).click();
  await money.getByRole('textbox', { name: 'Amount' }).fill('50');
  await p.screenshot({ path: `${SHOTS}/wcw-069-edit-cost.png` });
  await money.getByRole('button', { name: /^Save/ }).click();
  await p.waitForTimeout(600);
  const after = (await data(p)).expenses.filter((e) => e.spaceId === home);
  const changed = after.find((e) => e.title === cost.title && e.totalMinor === 5000);
  ok(after.length === before.length && changed && changed.date === cost.date && !after.some((e) => e.id === cost.id), 'saved as one cost of 50 on the same day');
  await p.getByRole('button', { name: 'Undo' }).click().catch(() => {});
  await p.waitForTimeout(400);
  ok((await data(p)).expenses.some((e) => e.id === cost.id && e.totalMinor === cost.totalMinor), 'Undo puts the old cost back');

  // Somebody corrects the same cost while its form is open here (another window of the app stands for them):
  // the form stays the form of that cost, saves nothing and says why, so it doesn't count twice (WCW-234).
  const editCost = async (page) => {
    await page.getByRole('button', { name: `More for ${cost.title}` }).first().click();
    await page.getByRole('menu').getByRole('menuitem', { name: 'Edit' }).click();
    const form = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: 'Change cost' }) });
    await form.getByRole('button', { name: 'Equally' }).click();
    return form;
  };
  const other = await ctx.newPage();
  await other.goto(`${B}/app/space?id=${home}&tab=money`);
  await editCost(p);
  await money.getByRole('textbox', { name: 'Amount' }).fill('55');
  const theirs = await editCost(other);
  await theirs.getByRole('textbox', { name: 'Amount' }).fill('56');
  await theirs.getByRole('button', { name: /^Save/ }).click();
  await theirs.waitFor({ state: 'hidden' });
  await money.getByRole('button', { name: /^Save/ }).click();
  const why = money.getByRole('alert').filter({ hasText: 'Not saved' });
  await why.waitFor();
  const inView = () => why.evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
  for (let i = 0; i < 20 && !(await inView()); i++) await p.waitForTimeout(100);
  await p.screenshot({ path: `${SHOTS}/wcw-234-cost-gone.png` });
  ok(/Someone changed or deleted this cost/.test(await why.innerText()) && (await inView()), 'the form says why it was not saved, and the whole message is on the screen');
  const now = (await data(p)).expenses.filter((e) => e.spaceId === home);
  ok(now.length === before.length && now.some((e) => e.title === cost.title && e.totalMinor === 5600) && !now.some((e) => e.totalMinor === 5500), 'a cost somebody corrected while its form was open here is there once, as they saved it');
  await money.getByRole('button', { name: 'Close' }).click();
  await money.waitFor({ state: 'hidden' });
  await other.close();

  // A grocery item: name and amount in one line.
  await p.goto(`${B}/app/space?id=${home}&tab=shopping`);
  const item = (await data(p)).shopping.find((x) => x.spaceId === home && !x.done);
  await p.locator(`[data-hold-key="${item.id}"]`).click({ button: 'right' });
  await menu.getByRole('menuitem', { name: 'Edit' }).click();
  const shop = sheet('Change item');
  await shop.waitFor();
  await shop.getByRole('textbox', { name: 'Item' }).fill('Bananas');
  // How many by tap: the quick 6, then one less and two more = 7, and the line says it.
  const qtyRow = shop.getByRole('group', { name: 'How many' });
  ok(await shop.getByRole('button', { name: 'One less' }).isDisabled(), 'one is the least: − is off at 1');
  await qtyRow.getByRole('button', { name: '6', exact: true }).click();
  ok((await shop.getByRole('textbox', { name: 'Item' }).inputValue()) === '6 Bananas', 'the quick 6 writes “6 Bananas”');
  await shop.getByRole('button', { name: 'One less' }).click();
  await shop.getByRole('button', { name: 'One less' }).click();
  await shop.getByRole('button', { name: 'One less' }).click();
  ok((await shop.getByRole('textbox', { name: 'Item' }).inputValue()) === '3 Bananas', '− steps down one at a time');
  const sizes = await qtyRow.locator('button').evaluateAll((bs) => bs.map((b) => Math.round(b.getBoundingClientRect().height)));
  ok(sizes.every((h) => h >= 40), `stepper and quick amounts are ≥ 40 px (${sizes.join(', ')})`);
  await shop.getByRole('textbox', { name: 'Item' }).fill('500 g flour');
  ok(!(await shop.getByRole('group', { name: 'How many' }).count()), 'a weight is not a count: no stepper');
  await shop.getByRole('textbox', { name: 'Item' }).fill('3 Bananas');
  await shop.getByRole('button', { name: 'Save' }).click();
  await p.waitForTimeout(600);
  const item2 = (await data(p)).shopping.find((x) => x.id === item.id);
  ok(item2 && item2.title === 'Bananas' && item2.qty === '3', 'grocery item saved as Bananas × 3, same item');

  // The last row clears the floating + (scrolled to the end).
  await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await p.waitForTimeout(300);
  const gap = await p.evaluate(() => {
    const rows = [...document.querySelectorAll('main [data-hold-key]')];
    const last = rows[rows.length - 1]?.getBoundingClientRect();
    const plus = document.querySelector('nav .add')?.getBoundingClientRect();
    return last && plus ? Math.round(plus.top - last.bottom) : null;
  });
  ok(gap === null || gap >= 24, `last row ends above + with room for a thumb (${gap} px)`);

  // Opened from inside a space: the poll doesn't ask which space; an unvoted poll has no bars.
  await p.goto(`${B}/app/space?id=${home}&tab=polls`);
  await p.getByRole('textbox', { name: 'Ask a question' }).fill('Where should we eat?');
  await p.getByRole('textbox', { name: 'Ask a question' }).press('Enter');
  const poll = sheet('New poll');
  await poll.waitFor();
  ok((await poll.getByRole('textbox', { name: 'Question' }).inputValue()) === 'Where should we eat?', 'the typed question opens the poll sheet');
  ok(!(await poll.getByRole('group', { name: 'Space' }).count()), 'from a space tab the poll does not ask for the space');
  await poll.getByRole('group', { name: 'Option ideas' }).getByRole('button').first().click();
  await poll.getByRole('group', { name: 'Option ideas' }).getByRole('button').first().click();
  await poll.getByRole('button', { name: /^Add poll with 2 options/ }).click();
  await p.waitForTimeout(700);
  const card = p.locator('.ic').filter({ hasText: 'Where should we eat?' }).first();
  ok((await p.getByRole('progressbar').count()) === 0 || !(await card.getByRole('progressbar').count()), 'a poll with no votes shows plain rows, no bars');

  // Changing a poll: untouched options keep their votes; a reworded one is cleared, and the sheet says so first.
  await card.getByRole('checkbox').first().check();
  await p.waitForTimeout(300);
  await p.getByRole('button', { name: 'More for “Where should we eat?”' }).click();
  await p.getByRole('menuitem', { name: 'Edit' }).click();
  const change = sheet('Change poll');
  await change.waitFor();
  const first = await change.getByRole('textbox', { name: 'Option 1' }).inputValue();
  await change.getByRole('textbox', { name: 'Option 2' }).fill('Somewhere new');
  ok(!(await change.getByText(/Saving clears/).count()), 'rewording an option nobody voted for clears nothing');
  await change.getByRole('textbox', { name: 'Option 1' }).fill(first + ' place');
  ok(await change.getByText('Saving clears 1 vote on the options you changed or removed.').isVisible(), 'the sheet says which votes a change clears before saving');
  await change.getByRole('textbox', { name: 'Option 1' }).fill(first);
  await change.getByRole('button', { name: 'Save poll' }).click();
  await p.waitForTimeout(700);
  ok(await card.getByText('Somewhere new', { exact: true }).isVisible(), 'the changed option shows on the poll');
  ok(await card.getByRole('checkbox', { name: first }).isChecked(), 'an unchanged option keeps its vote');

  // Hidden poll: no counts until I vote.
  await p.getByRole('textbox', { name: 'Ask a question' }).fill('Film tonight?');
  await p.getByRole('textbox', { name: 'Ask a question' }).press('Enter');
  const hp = sheet('New poll');
  await hp.waitFor();
  await hp.getByRole('textbox', { name: 'Option 1' }).fill('Dune');
  await hp.getByRole('textbox', { name: 'Option 2' }).fill('Heat');
  await hp.getByRole('switch', { name: /Hide votes until you vote/ }).click();
  await hp.getByRole('button', { name: /^Add poll with 2 options/ }).click();
  await p.waitForTimeout(700);
  const hidden = p.locator('.ic').filter({ hasText: 'Film tonight?' }).first();
  ok(await hidden.getByText(/Votes hidden until you vote/).isVisible(), 'a hidden poll says votes are hidden until you vote');
  await hidden.getByRole('checkbox', { name: 'Heat' }).check();
  await p.waitForTimeout(400);
  ok(await hidden.getByText(/^1 vote/).isVisible(), 'after voting, the count shows');

  // From + the poll sheet reads the same: ideas before a question is typed, said once (chips, not placeholders too).
  await p.locator('nav .add').click();
  await p.getByRole('dialog').getByRole('button', { name: /^Poll/ }).first().dispatchEvent('click');
  const plusPoll = sheet('New poll');
  await plusPoll.waitFor();
  ok((await plusPoll.getByRole('group', { name: 'Option ideas' }).getByRole('button').count()) > 0, 'from + the poll sheet offers option ideas too');
  const shown = await plusPoll.locator('input').evaluateAll((is) => is.map((i) => i.placeholder.trim()).filter(Boolean));
  const chips = await plusPoll.getByRole('group').getByRole('button').allInnerTexts();
  const twice = chips.map((c) => c.replace(/^\+\s*/, '').trim()).filter((c) => shown.includes(c));
  ok(twice.length === 0, `no idea is shown as both a placeholder and a chip (${twice.join(', ') || 'none'})`);
  const asks = await plusPoll.getByRole('group', { name: 'Things people often ask' }).getByRole('button').evaluateAll((bs) => bs.every((b) => b.scrollWidth <= b.clientWidth + 1 && b.getBoundingClientRect().right <= window.innerWidth));
  ok(asks, 'suggested questions show whole, none cut at the edge');
  await plusPoll.getByRole('button', { name: 'Close' }).click();
  await p.waitForTimeout(500);

  // A toast from the last add leaves when the next sheet opens (it covered fields before).
  await p.getByRole('textbox', { name: 'Ask a question' }).fill('Lunch?');
  await p.getByRole('textbox', { name: 'Ask a question' }).press('Enter');
  await sheet('New poll').waitFor();
  await p.waitForTimeout(500);
  // (the screen-reader announcement is a 1 px live region and stays: only the visible toast counts)
  // (a dismissed toast may stay in the page faded to nothing while it leaves)
  const toastLeft = await p.evaluate(() => [...document.querySelectorAll('body *')].some((e) => {
    if (e.childElementCount || e.textContent !== 'Hidden poll added' || e.getBoundingClientRect().width <= 2) return false;
    let o = 1;
    for (let n = e; n; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
    return o > 0.05;
  }));
  ok(!toastLeft, 'the last toast is gone once a new sheet opens');

  ok(errors.length === 0, `no page errors: ${errors.join(' | ')}`);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
