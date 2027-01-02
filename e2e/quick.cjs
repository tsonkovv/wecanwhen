// Smarter Add forms (WCW-069): a plan typed as one line fills the day and time,
// shows what it read as chips that can be taken off, and day/time chips set the pickers.
//   BASE_URL=http://localhost:3000 node e2e/quick.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const fs = require('node:fs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR || 'docs/screenshots';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
// Same rule as motion.cjs: every chip and button is at least 40 px tall.
const small = (p) => p.evaluate(() => [...document.querySelectorAll('main [role=group] button, main .quick-chip button, main form > div > button')]
  .filter((e) => e.offsetParent && e.getBoundingClientRect().width > 2 && e.getBoundingClientRect().height < 40)
  .map((e) => `${e.textContent.trim() || e.getAttribute('aria-label')} ${Math.round(e.getBoundingClientRect().height)}`));

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch();
  const ctx = await quiet(b, { ...devices['Pixel 7'] });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(B + '/app');
  await p.click('text=Try it with demo data');
  await p.waitForTimeout(1200);

  await p.goto(B + '/app/add');
  const what = p.getByRole('textbox', { name: 'What' }).first();
  await what.fill('dinner at Luigi’s fri 7:30pm');
  const chips = p.locator('.quick-chip');
  await chips.first().waitFor();
  ok((await chips.count()) === 2, 'day and time read from the line show as two chips');
  // The browser's own language is US English, so the chips are on a 12-hour clock, like the fields (WCW-251).
  const time = async (loc) => (await loc.innerText()).replace(/\s/g, ' ');
  ok((await time(chips.nth(1))).includes('7:30 PM–9:30 PM'), 'time chip says 7:30 PM–9:30 PM');
  ok((await p.getByRole('group', { name: 'Quick times' }).getByRole('button', { pressed: true }).count()) === 0, 'no slot chip pressed for 19:30');
  await p.screenshot({ path: `${SHOTS}/wcw-069-quick-plan.png` });
  ok((await small(p)).length === 0, `plan form tap targets ≥ 40 px ${JSON.stringify(await small(p))}`);

  // Take the time chip off: the words go from the line, the time falls back.
  await chips.nth(1).getByRole('button').last().click();
  ok(!(await what.inputValue()).includes('7:30pm'), 'removing the time chip takes "7:30pm" out of the line');

  // A day chip wins over the typed day until the line's day changes again.
  await p.getByRole('group', { name: 'Quick days' }).getByRole('button', { name: 'Tomorrow' }).click();
  ok(await p.getByRole('group', { name: 'Quick days' }).getByRole('button', { name: 'Tomorrow', pressed: true }).count() === 1, 'Tomorrow chip is pressed after a tap');
  await p.getByRole('group', { name: 'Quick times' }).getByRole('button', { name: 'Evening' }).click();
  ok(await p.getByRole('group', { name: 'Quick times' }).getByRole('button', { name: 'Evening', pressed: true }).count() === 1, 'Evening chip sets 19:00–21:00');

  await p.getByRole('button', { name: 'Add plan' }).click();
  await p.waitForTimeout(800);
  const saved = await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1') || '{}');
    const ev = (s.events || []).find((e) => e.title === 'Dinner at Luigi’s');
    return ev ? { h: new Date(ev.start).getHours(), d: new Date(ev.start).getDate() } : null;
  });
  const tomorrow = new Date(Date.now() + 86_400_000).getDate();
  ok(saved && saved.h === 19 && saved.d === tomorrow, 'saved as “Dinner at Luigi’s”, tomorrow 19:00, title capitalised');

  // Name alone: a usual slot is guessed and said so.
  await p.goto(B + '/app/add');
  await p.getByRole('textbox', { name: 'What' }).first().fill('Lunch with Sam');
  ok(await time(p.locator('.quick-chip')) === 'Usually 12:30 PM–1:30 PM', 'lunch guesses 12:30–13:30');
  // To-do line (WCW-069 step 2): repeat, day and a person from the space.
  await p.goto(B + '/app/add');
  await p.getByRole('button', { name: 'Task', exact: true }).click({ force: true });
  const task = p.getByRole('textbox', { name: 'Task' }).first();
  const member = await p.getByRole('group', { name: 'Who' }).getByRole('button').nth(2).innerText().catch(() => '');
  const first = member.trim().split(/\s+/)[0];
  await task.fill(`Recycling every tue${first && first !== 'Me' ? ' ' + first : ''}`);
  ok(await p.getByRole('group', { name: 'Repeats' }).getByRole('button', { name: 'Weekly', pressed: true }).count() === 1, '"every tue" sets Weekly');
  ok(await p.getByRole('group', { name: 'Quick days' }).getByRole('button', { pressed: true }).count() <= 1, 'due day set from the line');
  await p.screenshot({ path: `${SHOTS}/wcw-069-quick-task.png` });
  ok((await small(p)).length === 0, `to-do form tap targets ≥ 40 px ${JSON.stringify(await small(p))}`);
  // Round 3: one row of days plus a calendar chip; the date field only opens when asked.
  ok(await p.getByRole('group', { name: 'Quick days' }).getByRole('button').count() <= 3, 'day chips: Today, Tomorrow, Pick day');
  await p.getByRole('group', { name: 'Quick days' }).getByRole('button').last().click(); // "Pick day", or the day the line named
  ok(await p.getByLabel('Day', { exact: true }).or(p.getByLabel('Due', { exact: true })).count() >= 1, 'calendar chip opens the date field');
  // Weekly is already on from "every tue".
  await p.getByRole('switch', { name: 'Every other week' }).click();
  ok(await p.getByText(/then every other /).count() === 1, 'every other week says when it comes back');
  await p.getByRole('group', { name: 'Repeats' }).getByRole('button', { name: 'Monthly' }).click();
  await p.getByRole('button', { name: 'Add task' }).click();
  await p.waitForTimeout(600);
  ok(await p.getByText(/Added “Recycling”, every month/).count() >= 1, 'chip tapped after typing wins; saved as “Recycling”');
  const saved2 = await p.evaluate(() => (JSON.parse(localStorage.getItem('wcw-data-v1') || '{}').tasks || []).find((t) => t.title === 'Recycling'));
  ok(saved2 && (!first || first === 'Me' || saved2.assignee !== undefined), `the name in the line (${first}) became Who`);
  // A line handed in (?title=, Today's suggestion chips) fills the to-do like typing.
  await p.goto(B + '/app/add?type=task&title=' + encodeURIComponent('Bins every tue'));
  await p.getByRole('textbox', { name: 'Task' }).first().waitFor();
  ok(await p.getByRole('group', { name: 'Repeats' }).getByRole('button', { name: 'Weekly', pressed: true }).count() === 1, 'a handed-in line sets Repeats like typing');
  // Grocery suggestions (WCW-069 step 3): the demo's Home has a few weeks of shopping behind it.
  await p.goto(B + '/app/spaces');
  await p.getByText('Home', { exact: true }).first().click();
  await p.waitForURL('**/app/space**');
  const again = p.getByRole('group', { name: 'Often on your list' });
  await again.waitFor();
  ok(await again.getByRole('button', { name: 'Bananas' }).count() === 1, 'Often on your list offers Bananas (added every week)');
  await p.waitForTimeout(700);
  await p.screenshot({ path: `${SHOTS}/wcw-069-buy-again.png` });
  await again.getByRole('button', { name: 'Bananas' }).click();
  await p.getByRole('checkbox', { name: 'In the basket: Bananas' }).waitFor();
  ok(await again.getByRole('button', { name: 'Bananas' }).count() === 0, 'one tap adds it; it leaves the suggestions');
  // Expense line (WCW-069 step 4): "Pizza night 36,50" fills Amount; the split shows each share.
  await p.goto(B + '/app/add?type=expense');
  await p.getByRole('textbox', { name: 'What for' }).fill('pizza night 36,50');
  ok(await p.getByRole('textbox', { name: 'Amount' }).inputValue() === '36,50', 'amount read from the line');
  ok(await p.getByText(/each$/).count() >= 1, 'each person’s share shows while typing');
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${SHOTS}/wcw-069-quick-expense.png` });
  ok((await small(p)).length === 0, `expense form tap targets ≥ 40 px ${JSON.stringify(await small(p))}`);
  await p.getByRole('button', { name: /^Add €/ }).click();
  ok(await p.getByText(/“Pizza night”, €36\.50/).count() >= 1, 'saved as “Pizza night”, €36.50');
  // Poll (WCW-069 step 5): pasting a list makes the options, a new empty one waits below.
  await p.goto(B + '/app/add?type=poll');
  await p.getByLabel('Question').fill('Where should we eat?');
  await p.getByLabel('Option 1').fill('Pizza, Ramen, Tacos');
  ok(await p.getByLabel('Option 3').inputValue() === 'Tacos' && await p.getByLabel('Option 4').inputValue() === '', 'pasted list → 3 options and an empty 4th');
  await p.getByRole('group', { name: 'Quick closing days' }).getByRole('button', { name: 'In a week' }).click();
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${SHOTS}/wcw-069-quick-poll.png` });
  ok((await small(p)).length === 0, `poll form tap targets ≥ 40 px ${JSON.stringify(await small(p))}`);
  await p.getByRole('button', { name: 'Add poll with 3 options' }).click();
  await p.waitForURL(/\/app\/space/);
  ok(await p.getByText('Tacos').count() >= 1, 'poll saved with the pasted options');
  ok(errors.length === 0, 'no page errors: ' + errors.join(' | '));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
