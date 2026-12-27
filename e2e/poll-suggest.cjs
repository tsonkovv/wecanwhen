// Anyone can add an answer to an open poll (WCW-145): another idea, or on a date poll
// another time. Whoever adds it votes for it; the same answer twice only moves the vote.
// Somebody changing the poll meanwhile takes none of them away (WCW-253).
//   BASE_URL=http://localhost:3000 node e2e/poll-suggest.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const data = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1') || '{}'));

(async () => {
  const b = await chromium.launch();
  const ctx = await quiet(b, { ...devices['iPhone 13'] });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const sheet = (name) => p.getByRole('dialog').filter({ has: p.getByRole('heading', { name }) });

  await p.goto(B + '/app');
  await p.click('text=Try it with demo data');
  await p.getByRole('link', { name: /Spaces/ }).first().waitFor();
  const st = await data(p);
  const dinner = st.polls.find((x) => x.question === 'Weekend dinner?');
  const crew = dinner.spaceId;
  const home = st.spaces.find((s) => s.name === 'Home').id;

  // A date poll offers another time; it lands in time order with my vote on it.
  await p.goto(`${B}/app/space?id=${crew}&tab=polls`);
  const card = p.locator('.ic').filter({ hasText: 'Weekend dinner?' }).first();
  await card.getByRole('button', { name: 'Suggest another time' }).click();
  await card.getByRole('button', { name: 'Add', exact: true }).click();
  await p.waitForTimeout(500);
  const after = (await data(p)).polls.find((x) => x.id === dinner.id);
  ok(after.options.length === 4, 'another time is added to the date poll');
  const added = after.options.find((o) => !dinner.options.some((d) => d.id === o.id));
  ok(added.votes.includes('me') && added.start && added.end - added.start === dinner.options[0].end - dinner.options[0].start, 'the new time carries my vote and the poll’s length');
  ok(after.options.every((o, i) => i === 0 || o.start >= after.options[i - 1].start), 'times stay in time order');
  ok(await p.getByText(/with your vote/).first().isVisible(), 'a toast says the answer went in with my vote');
  ok(await card.getByRole('checkbox', { name: added.label }).isChecked(), 'the new time shows ticked');

  // A plain poll: type another idea; the same words again only move the vote.
  await p.goto(`${B}/app/space?id=${home}&tab=polls`);
  await p.getByRole('textbox', { name: 'Ask a question' }).fill('Where should we eat?');
  await p.getByRole('textbox', { name: 'Ask a question' }).press('Enter');
  const poll = sheet('New poll');
  await poll.waitFor();
  await poll.getByRole('group', { name: 'Option ideas' }).getByRole('button').first().click();
  await poll.getByRole('group', { name: 'Option ideas' }).getByRole('button').first().click();
  await poll.getByRole('button', { name: /^Add poll with 2 options/ }).click();
  await p.waitForTimeout(700);
  const eat = p.locator('.ic').filter({ hasText: 'Where should we eat?' }).first();
  await eat.getByRole('button', { name: 'Suggest another answer' }).click();
  await eat.getByRole('textbox', { name: 'Your answer' }).fill('Tapas');
  await eat.getByRole('textbox', { name: 'Your answer' }).press('Enter');
  await p.waitForTimeout(400);
  ok(await eat.getByRole('checkbox', { name: 'Tapas' }).isChecked(), 'a typed answer is added with my vote');
  await eat.getByRole('button', { name: 'Suggest another answer' }).click();
  await eat.getByRole('textbox', { name: 'Your answer' }).fill('  tapas ');
  await eat.getByRole('button', { name: 'Add', exact: true }).click();
  await p.waitForTimeout(400);
  ok((await eat.getByRole('checkbox', { name: /tapas/i }).count()) === 1, 'the same answer is not added twice');
  ok(await p.getByText(/was already there/).first().isVisible(), 'the toast says it was already there');

  // Undo takes the answer back out.
  await eat.getByRole('button', { name: 'Suggest another answer' }).click();
  await eat.getByRole('textbox', { name: 'Your answer' }).fill('Ramen');
  await eat.getByRole('button', { name: 'Add', exact: true }).click();
  await p.getByRole('button', { name: 'Undo' }).last().click();
  await p.waitForTimeout(400);
  ok(!(await eat.getByRole('checkbox', { name: 'Ramen' }).count()), 'Undo takes the suggested answer back out');

  // A poll that grew to ten answers, changed in one window while an eleventh comes in from another (WCW-253).
  const ten = ['Tacos', 'Curry', 'Pho', 'Pasta', 'Falafel', 'Gyros', 'Bibimbap'];
  await p.evaluate(({ ten }) => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
    const poll = s.polls.find((x) => x.question === 'Where should we eat?');
    poll.options.push(...ten.map((label, i) => ({ id: `ten${i}`, label, votes: [] })));
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
  }, { ten });
  await p.reload();
  const eaten = async () => (await data(p)).polls.find((x) => x.question === 'Where should we eat?' || x.question === 'Where do we eat?');
  ok((await eaten()).options.length === 10, 'a poll with ten answers');
  await p.getByRole('button', { name: 'More for “Where should we eat?”' }).click();
  await p.locator('[role="menuitem"]:visible, dialog[open] button:visible').filter({ hasText: /^Edit$/ }).first().click();
  const edit = sheet('Change poll');
  await edit.waitFor();
  ok((await edit.locator('input').evaluateAll((x) => x.map((i) => i.value))).filter((v) => ten.includes(v)).length === 7, 'the form shows every one of them');
  const other = await ctx.newPage();
  await other.goto(`${B}/app/space?id=${home}&tab=polls`);
  const there = other.locator('.ic').filter({ hasText: 'Where should we eat?' }).first();
  await there.getByRole('button', { name: 'Suggest another answer' }).click();
  await there.getByRole('textbox', { name: 'Your answer' }).fill('Dumplings');
  await there.getByRole('button', { name: 'Add', exact: true }).click();
  await there.getByRole('checkbox', { name: 'Dumplings' }).waitFor();
  await p.bringToFront();
  await edit.getByLabel('Question').fill('Where do we eat?');
  await edit.locator('button[type=submit]').click();
  await edit.waitFor({ state: 'hidden' });
  const saved = await eaten();
  ok(saved.question === 'Where do we eat?' && saved.options.length === 11 && saved.options.some((o) => o.label === 'Dumplings' && o.votes.length === 1), 'saved: the new question, all ten answers, and the one added meanwhile with its vote');
  await p.getByRole('button', { name: 'Undo' }).last().click();
  await p.waitForTimeout(400);
  const undone = await eaten();
  ok(undone.question === 'Where should we eat?' && undone.options.length === 11, 'Undo takes back the question, and nobody’s answer');
  await other.close();
  await eat.getByRole('checkbox', { name: 'Dumplings' }).uncheck(); // one answer in front again, so there is one to close it with

  // Nothing to suggest on a decided poll.
  await eat.getByRole('checkbox', { name: 'Tapas' }).waitFor();
  await p.getByRole('button', { name: 'Close poll', exact: true }).first().click();
  await p.getByRole('alertdialog').getByRole('button', { name: 'Close poll' }).click(); // votes are missing: it asks first (WCW-248)
  await p.waitForTimeout(500);
  ok(!(await eat.getByRole('button', { name: 'Suggest another answer' }).count()), 'a decided poll takes no new answers');

  const w = await p.evaluate(() => document.documentElement.scrollWidth);
  ok(w <= 390, `fits the phone width (${w})`);
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
