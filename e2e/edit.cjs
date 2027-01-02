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

  // The same for everything else that opens its form again (WCW-268). Deleted in the other window while the form is open here:
  // it stays the form of that thing, saves nothing and says so. Changed there: what wasn't touched here stays as it stands now.
  const rowOf = (page, id) => page.locator(`[data-hold-key="${id}"]`).first();
  const choose = async (page, id, item) => {
    await rowOf(page, id).getByRole('button', { name: /^More for/ }).click();
    await page.getByRole('menu').getByRole('menuitem', { name: item }).click();
  };
  const formOf = async (page, id, title) => {
    await choose(page, id, 'Edit');
    const form = page.locator('dialog[open]').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
    await form.waitFor();
    return form;
  };
  const submit = (form) => form.locator('button[type="submit"]');
  const one = async (list, id) => (await data(p))[list].find((x) => x.id === id);
  /** Here the form is opened and typed in, there `theirs` happens; once this window has heard of it, Save is tapped. */
  const meanwhile = async ({ url, id, title }, type, theirs) => {
    await p.goto(B + url);
    await other.goto(B + url);
    const form = await formOf(p, id, title);
    await type(form);
    const was = await rowOf(p, id).innerText();
    await theirs();
    await p.waitForFunction(([id, was]) => document.querySelector(`[data-hold-key="${id}"]`)?.innerText !== was, [id, was]);
    const says = (await submit(form).innerText()).trim();
    await submit(form).click();
    return { form, says };
  };
  const deleted = async (what, list, it, type) => {
    const had = (await data(p))[list].length;
    const { form, says } = await meanwhile(it, type, () => choose(other, it.id, /^Delete/));
    const said = await form.getByRole('alert').filter({ hasText: 'Not saved' }).innerText({ timeout: 2000 }).catch(() => 'nothing');
    ok(/^Save/.test(says) && /Somebody deleted it meanwhile\./.test(said), `${what} deleted meanwhile: still its own form (“${says}”), and it says why nothing is saved (${said.replace(/\s+/g, ' ')})`);
    ok((await data(p))[list].length === had - 1, `${what} deleted meanwhile isn't made a second time`);
  };
  const changeThere = async (it, type) => {
    const form = await formOf(other, it.id, it.title);
    await type(form);
    await submit(form).click();
    await form.waitFor({ state: 'hidden' });
  };
  const days = (form) => form.getByRole('group', { name: 'Quick days' }).getByRole('button', { pressed: false });
  const same = (a, b, keys) => keys.every((k) => JSON.stringify(a[k]) === JSON.stringify(b[k]));

  const aPlan = { id: ev.id, title: 'Change plan' }, onItsDay = (e) => ({ ...aPlan, url: `/app/calendar?date=${new Date(e.start).toLocaleDateString('sv')}` });
  let there, here = ev2;
  await meanwhile(onItsDay(here), (f) => f.getByRole('textbox', { name: 'What' }).fill('Movie marathon'), async () => {
    await changeThere(aPlan, (f) => days(f).filter({ hasText: 'Tomorrow' }).click());
    there = await one('events', ev.id);
  });
  here = await one('events', ev.id);
  ok(there.start !== ev2.start && here.title === 'Movie marathon' && same(here, there, ['start', 'end', 'allDay', 'rsvp']), `a plan moved meanwhile stays where it was moved to when only its name is changed here (${new Date(here.start)})`);
  const tomorrow = here.start;
  await meanwhile(onItsDay(here), (f) => f.getByRole('group', { name: 'Quick times' }).getByRole('button', { name: 'Morning' }).click(), async () => {
    await changeThere(aPlan, async (f) => { await f.getByRole('textbox', { name: 'What' }).fill('Film club'); await days(f).last().click(); });
    there = await one('events', ev.id);
  });
  here = await one('events', ev.id);
  ok(there.start !== tomorrow && here.title === 'Film club' && new Date(here.start).getDate() === new Date(there.start).getDate() && new Date(here.start).getHours() === 9, 'and with only its hours changed here it keeps their day and their name');
  await deleted('a plan', 'events', onItsDay(here), (f) => f.getByRole('textbox', { name: 'What' }).fill('Film night'));

  const tasks = (await data(p)).tasks.filter((t) => t.spaceId === home), school = tasks.find((t) => t.time && t.place), chore = tasks.find((t) => !t.time && !t.repeat);
  const aTask = { url: `/app/space?id=${home}&tab=tasks`, id: school.id, title: 'Change task' };
  await meanwhile(aTask, (f) => f.getByRole('textbox', { name: 'Task' }).fill('Parents’ evening, both kids'), async () => {
    await changeThere(aTask, async (f) => { await days(f).first().click(); await f.getByRole('group', { name: 'Who' }).getByRole('button', { name: 'Jamie' }).click(); });
    there = await one('tasks', school.id);
  });
  here = await one('tasks', school.id);
  ok(there.due !== school.due && here.title === 'Parents’ evening, both kids' && same(here, there, ['due', 'time', 'mins', 'place', 'note', 'kind', 'assignee']), `a task moved meanwhile keeps its new day, and who took it, when only its name is changed here (${here.due}, ${here.assignee})`);
  await deleted('a task', 'tasks', { ...aTask, id: chore.id }, (f) => f.getByRole('textbox', { name: 'Task' }).fill('Clean the kitchen'));

  // A long-term reminder is a task with a form of its own. Ticked off meanwhile, it waits for next year.
  await p.evaluate((spaceId) => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1')), far = new Date(Date.now() + 100 * 86_400_000).toISOString().slice(0, 10);
    s.tasks.push({ id: 'far-off', spaceId, title: 'Car insurance', due: far, done: false, createdAt: Date.now(), repeat: { every: 'month', interval: 12, start: far }, remind: { days: 30 } });
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
  }, home);
  const aReminder = { url: '/app/reminders', id: 'far-off', title: 'Change reminder' }, due = (await one('tasks', 'far-off')).due;
  await meanwhile(aReminder, (f) => f.getByRole('textbox', { name: 'What' }).fill('Car insurance, the new one'), async () => {
    await choose(other, 'far-off', 'Done already');
    there = await one('tasks', 'far-off');
  });
  here = await one('tasks', 'far-off');
  ok(there.due > due && here.title === 'Car insurance, the new one' && here.due === there.due, `a reminder ticked off meanwhile isn't due again when only its name is changed here (${here.due})`);
  await deleted('a reminder', 'tasks', aReminder, (f) => f.getByRole('textbox', { name: 'What' }).fill('Car papers'));

  const note = (await data(p)).notes.find((n) => n.spaceId === home);
  await deleted('a note', 'notes', { url: `/app/space?id=${home}&tab=notes`, id: note.id, title: 'Change note' }, (f) => f.getByRole('textbox', { name: 'Note' }).fill('Wi-Fi: on the fridge door'));

  const milk = (await data(p)).shopping.find((x) => x.spaceId === home && !x.done && x.qty === '2');
  const aThing = { url: `/app/space?id=${home}&tab=shopping`, id: milk.id, title: 'Change item' };
  await meanwhile(aThing, (f) => f.getByRole('textbox', { name: 'Item' }).fill(`2 ${milk.title} for coffee`), () => changeThere(aThing, (f) => f.getByRole('textbox', { name: 'Item' }).fill(`4 ${milk.title}`)));
  here = await one('shopping', milk.id);
  ok(here.title === `${milk.title} for coffee` && here.qty === '4', `a grocery item keeps the amount somebody changed meanwhile when only its name is changed here (${here.title} × ${here.qty})`);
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
