// Detailed shared to-dos (WCW-058): type, time and place show on the list, tapping
// opens the details, the person it's for sees "New for you" (no alerts), timed ones
// show on the Calendar day and block the person on it in Find time. On a free plan
// the Add form offers the details as Pro and plain chores still work.
//   BASE_URL=http://localhost:3000 node e2e/todos.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const fs = require('node:fs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR || 'docs/screenshots';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch();
  const ctx = await quiet(b, { ...devices['iPhone 13'] });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));

  await p.goto(B + '/app');
  await p.click('text=Try it with demo data');
  await p.getByRole('link', { name: /Spaces/ }).first().waitFor();
  const home = await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).spaces.find((s) => s.name === 'Home').id);
  // Last looked a minute before the demo arrived, so what Jamie gave me is new.
  await p.evaluate(() => localStorage.setItem('wcw-tasks-seen', String(Date.now() - 60_000)));
  await p.goto(`${B}/app/space?id=${home}&tab=tasks`);

  const row = p.getByRole('listitem').filter({ hasText: 'Parents’ evening' });
  await row.waitFor();
  ok(await row.getByText(/(17:30|5:30\s?PM) · Room 12 · You/).isVisible(), 'the list shows time and place');
  ok(await row.getByText('New for you').isVisible(), 'a to-do someone gave me is marked New for you');
  ok(await p.getByText(/One task was added for you since you last looked/).isVisible(), 'one calm line instead of alerts');
  ok(!(await p.getByRole('listitem').filter({ hasText: 'Car service' }).getByText('New for you').isVisible()), 'a to-do I gave someone else is not marked for me');
  await p.screenshot({ path: `${SHOTS}/app-todos-list.png` });

  await p.getByRole('button', { name: /^Parents’ evening/ }).click();
  const dialog = p.getByRole('dialog').filter({ has: p.getByRole('heading', { name: 'Change task' }) });
  await dialog.waitFor();
  ok(await dialog.getByRole('textbox', { name: 'Task' }).inputValue() === 'Parents’ evening', 'tapping a to-do opens it');
  ok(await dialog.getByText(/^Add a time, a place and notes, or a task only you can see\./).isVisible(), 'on the free plan the details are offered as Pro');
  await p.waitForTimeout(400);
  await p.screenshot({ path: `${SHOTS}/app-todos-open-free.png` });
  await dialog.getByRole('textbox', { name: 'Task' }).fill('Parents’ evening, bring the form');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await p.getByText('Saved “Parents’ evening, bring the form”').first().waitFor();
  const kept = await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).tasks.find((t) => t.title.startsWith('Parents')));
  ok(kept.time === '17:30' && kept.place === 'Room 12' && kept.kind === 'school', 'saving on the free plan keeps the details already there');

  // Leaving the list marks it seen.
  await p.goto(`${B}/app/calendar`);
  await p.goto(`${B}/app/space?id=${home}&tab=tasks`);
  await p.getByRole('listitem').filter({ hasText: 'Parents’ evening' }).waitFor();
  ok(!(await p.getByText('New for you').isVisible()), 'once seen, it is just a to-do');

  // Calendar: the day shows its to-dos.
  const day = new Date(); day.setDate(day.getDate() + 2);
  await p.goto(`${B}/app/calendar?date=${iso(day)}`);
  await p.getByRole('heading', { name: 'Tasks' }).waitFor();
  ok(await p.getByRole('listitem').filter({ hasText: 'Parents’ evening' }).isVisible(), 'the Calendar day lists its to-dos');
  await p.screenshot({ path: `${SHOTS}/app-todos-calendar.png` });

  // Find time: the person on a timed to-do is busy then, without the title.
  await p.evaluate(({ home, d }) => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
    s.availability = s.availability.filter((a) => a.spaceId !== home);
    const at = (h) => new Date(`${d}T${h}:00`).getTime();
    for (const m of ['me', 'demo-jamie']) s.availability.push({ id: `free-${m}`, spaceId: home, memberId: m, start: at('09:00'), end: at('21:00'), status: 'free' });
    s.activeSpaceId = home;
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
  }, { home, d: iso(day) });
  await p.goto(`${B}/app/find-time`);
  await p.getByRole('button', { name: 'Plan' }).first().waitFor();
  const labels = await p.locator('label').allTextContents();
  const before = labels.some((t) => /9(:00)?\s?AM\u2060?–\u2060?5:30\s?PM|09:00\u2060?–\u2060?17:30/.test(t));
  const after = labels.some((t) => /6:30\s?PM\u2060?–\u2060?9(:00)?\s?PM|18:30\u2060?–\u2060?21:00/.test(t));
  ok(before && after, `everyone is free until 17:30 and again from 18:30, around the to-do (${labels.filter((t) => /–/.test(t)).slice(0, 4).join(' | ')})`);
  ok(!(await p.getByText('Parents’ evening').isVisible()), 'Find time never shows what the to-do is');

  // Free plan: plain chores from the Add form.
  await p.goto(`${B}/app/space?id=${home}&tab=tasks`);
  await p.getByRole('button', { name: 'Add task' }).first().waitFor();
  await p.getByRole('textbox', { name: 'Add task' }).fill('Water the plants');
  await p.getByRole('button', { name: 'Add task' }).first().click();
  ok(await p.getByRole('listitem').filter({ hasText: 'Water the plants' }).isVisible(), 'plain chores still work on the free plan');

  ok(errors.length === 0, `no page errors (${errors.join('; ')})`);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
