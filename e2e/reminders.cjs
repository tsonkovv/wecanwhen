// WCW-224: long-term reminders ("Don't forget"). One is added from Add with an idea and a rough
// date; it stays off Today and the to-do list for months, hangs on the year string, comes up on
// Today a month before its date and moves to next year when ticked. "I know when the last one was",
// the item menu, the calendar file, the first ideas on Today, an alert's link, 320 px in five languages.
//   BASE_URL=http://localhost:3000 [SCREENSHOT_DIR=…] node e2e/reminders.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const fs = require('node:fs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR || 'docs/screenshots';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch();
  const errors = [];
  const open = async (at, opts = {}) => {
    // Less motion: with the date held still, Astryx starts its row animations in the wrong second.
    const ctx = await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB', timezoneId: 'Europe/Prague', reducedMotion: 'reduce', ...opts });
    ctx.setDefaultTimeout(8000);
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    await p.clock.setFixedTime(new Date(at));
    await p.goto(B + '/app');
    await p.getByRole('button', { name: /demo data/i }).click();
    await p.locator('main .today-widget').first().waitFor();
    return p;
  };
  const tasks = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).tasks);
  const saved = async (p, title) => (await tasks(p)).find((t) => t.title === title);
  const homeOf = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).spaces.find((s) => s.name === 'Home').id);
  const visit = async (p, path, day) => { if (day) await p.clock.setFixedTime(new Date(`${day}T10:00:00+01:00`)); await p.goto(B + path); };
  // The sheet away first, and the row away from the edges: a toast may cover the bottom of the screen.
  const press = async (at) => {
    await at.page().waitForFunction(() => ![...document.querySelectorAll('dialog')].some((d) => d.open));
    await at.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await at.click();
  };
  const more = (box, title) => press(box.getByRole('button', { name: `More for ${title}` }));
  const today = (p) => p.locator('section[aria-labelledby="remind-h"]');

  // 1. Added from Add: an idea fills in the rest, only the date is asked.
  const p = await open('2027-02-10T10:00:00+01:00');
  await p.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Add' }).click();
  await p.getByRole('dialog').getByText('Don’t forget').click();
  const form = p.getByRole('dialog');
  await form.getByRole('textbox', { name: 'What' }).waitFor();
  await form.getByRole('button', { name: 'Car insurance' }).click();
  ok(await form.getByRole('textbox', { name: 'What' }).inputValue() === 'Car insurance', 'an idea fills in what it is');
  ok(await form.getByRole('button', { name: 'Every year' }).getAttribute('aria-pressed') === 'true' && await form.getByRole('button', { name: 'A month before' }).getAttribute('aria-pressed') === 'true', 'and how often, and how early');
  await form.getByRole('button', { name: 'Add reminder' }).click();
  ok(await form.getByText('Pick the day.').first().isVisible(), 'without a date it asks for one');
  await form.getByRole('button', { name: 'In 3 months' }).click();
  ok(await form.getByText('Quiet until 10 Apr, then on Today until it’s done.').isVisible(), 'the form says when it will show up');
  await form.getByRole('button', { name: 'Add reminder' }).click();
  await p.getByText('“Car insurance” is quiet until 10 Apr').first().waitFor();
  const car = await saved(p, 'Car insurance');
  ok(car.due === '2027-05-10' && car.remind.days === 30 && car.remind.about === 'car' && car.repeat.every === 'month' && car.repeat.interval === 12, 'saved with its date, rhythm and lead');

  // 2. It rests: nowhere but on its page, and a door says what is next.
  const home = await homeOf(p);
  await visit(p, '/app');
  await p.locator('main .today-widget').first().waitFor();
  ok(await p.locator('main').getByText('Car insurance').count() === 0, 'not on Today for two months');
  await visit(p, `/app/space?id=${home}&tab=tasks`);
  await p.getByTestId('reminders-door').waitFor();
  ok(await p.getByRole('listitem').filter({ hasText: 'Car insurance' }).count() === 0, 'nor among the space’s to-dos');
  ok(await p.getByTestId('reminders-door').getByText('Next: Car insurance, 10 May').isVisible(), 'the row to the page says what is next');
  await p.getByTestId('reminders-door').getByText('Don’t forget').click();
  await p.waitForURL(/\/app\/reminders/);
  const row = p.getByRole('listitem').filter({ hasText: 'Car insurance' });
  await row.waitFor();
  ok(await p.locator('section[aria-labelledby="remind-later"]').getByText('Car insurance').isVisible(), 'its page keeps it under Later');
  await p.getByRole('button', { name: 'May: Car insurance' }).click();
  ok(await p.locator('.year-tag').count() === 1, 'it hangs on its month of the string');
  await visit(p, '/app/calendar?date=2027-05-10');
  await p.getByTestId('reminders-door').waitFor();
  ok(await p.getByRole('listitem').filter({ hasText: 'Car insurance' }).count() === 0, 'and Calendar doesn’t list it as a to-do of that day yet');
  await visit(p, '/app/reminders');
  await row.waitFor();
  ok(await p.getByText('With Pro your phone tells you too.', { exact: false }).isVisible(), 'phone alerts are said to be part of Pro, with the free way next to it');
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/app-reminders.png`, fullPage: true });

  // 3. The menu: its own actions, and a file with the alarm for the phone's calendar.
  await more(p, 'Car insurance');
  ok(await p.getByRole('menuitem', { name: 'Remind me in a week' }).count() === 0, 'nothing to put off while it rests');
  const file = p.waitForEvent('download');
  await p.getByRole('menuitem', { name: 'Save to your calendar app' }).click();
  const ics = fs.readFileSync(await (await file).path(), 'utf8');
  ok(/DTSTART;VALUE=DATE:20270510/.test(ics) && /RRULE:FREQ=/.test(ics) && /BEGIN:VALARM/.test(ics), 'free: the calendar file carries the date, the rhythm and an alarm');

  // 4. A month before, it is on Today. A week's peace, then ticked: next year.
  await visit(p, '/app', '2027-04-10');
  await today(p).getByRole('listitem').filter({ hasText: 'Car insurance' }).waitFor();
  ok(await today(p).getByText(/in 30 days/).isVisible(), 'a month before, it is on Today');
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/app-reminders-today.png` });
  await more(today(p), 'Car insurance');
  await p.getByRole('menuitem', { name: 'Remind me in a week' }).click();
  await p.getByText('“Car insurance” is back on Sat 17 Apr').first().waitFor();
  await p.waitForFunction(() => !document.querySelector('section[aria-labelledby="remind-h"]'));
  ok((await saved(p, 'Car insurance')).remind.later === '2027-04-17', 'put off for a week, it leaves Today');
  await visit(p, '/app', '2027-04-17');
  await today(p).getByRole('checkbox', { name: /Car insurance/ }).click();
  await p.waitForFunction(() => JSON.parse(localStorage.getItem('wcw-data-v1')).tasks.some((t) => t.title === 'Car insurance' && t.due === '2028-05-10'));
  const next = await saved(p, 'Car insurance');
  ok(!next.done && next.remind.last === '2027-04-17' && !next.remind.later, 'ticked, it moves to the same date next year and remembers when');

  // 5. "The last one was half a year ago" is enough, and a check-up counts from the day it was done.
  await visit(p, '/app/reminders', '2027-04-18');
  await p.getByRole('button', { name: 'Health' }).click();
  await p.getByRole('button', { name: 'Yearly check-up' }).click();
  ok(await form.getByRole('radio', { name: 'Last time' }).isChecked(), 'for a check-up it asks when the last one was');
  await form.getByRole('button', { name: '6 months ago' }).click();
  ok(await form.getByText(/Next time: 18 Oct\./).isVisible(), 'and works out the next one');
  ok(await form.getByText('Only you see it.').isVisible(), 'health goes to your own space');
  await form.getByRole('button', { name: 'Add reminder' }).click();
  await p.locator('section[aria-labelledby="remind-later"]').getByText('Yearly check-up').waitFor();
  await more(p, 'Yearly check-up');
  await p.getByRole('menuitem', { name: 'Done already' }).click();
  await p.waitForFunction(() => JSON.parse(localStorage.getItem('wcw-data-v1')).tasks.some((t) => t.title === 'Yearly check-up' && t.due === '2028-04-18'));
  ok(true, 'done early: the next one is a year from that day');

  // 6. Changed from its row, and undone.
  await press(p.getByRole('listitem').filter({ hasText: 'Car insurance' }).getByRole('button', { name: /^Car insurance/ }));
  await form.getByRole('heading', { name: 'Change reminder' }).waitFor();
  await form.getByRole('textbox', { name: 'What' }).fill('Car insurance, the new one');
  await form.getByRole('button', { name: '2 months before' }).click();
  await form.getByRole('button', { name: 'Save' }).click();
  await p.getByText('Saved “Car insurance, the new one”').first().waitFor();
  ok((await saved(p, 'Car insurance, the new one')).remind.days === 60, 'a change is saved in place');
  await p.getByRole('button', { name: 'Undo' }).first().click();
  await p.waitForFunction(() => JSON.parse(localStorage.getItem('wcw-data-v1')).tasks.some((t) => t.title === 'Car insurance' && t.remind.days === 30));
  ok(true, 'and Undo puts it back');

  // 7. An alert opens the page at its reminder.
  await visit(p, `/app/reminders?r=${car.id}`);
  await p.locator('.is-just-added').filter({ hasText: 'Car insurance' }).waitFor({ timeout: 4000 });
  ok(true, 'an alert’s link shows which one it is about');
  await p.context().close();

  // 8. Small mistakes it must not make.
  const m = await open('2027-02-10T10:00:00+01:00');
  await visit(m, '/app/add?type=reminder');
  await m.getByRole('textbox', { name: 'What' }).fill('Road tax');
  await m.getByRole('button', { name: 'Add reminder' }).click();
  ok(await m.getByText('Pick the day.').first().isVisible(), 'the Add page asks for the date too, it never takes today');

  // Given to someone at home, then an idea that belongs to your own space: they aren't in it.
  await m.evaluate(() => { const s = JSON.parse(localStorage.getItem('wcw-data-v1')); s.activeSpaceId = s.spaces.find((x) => x.name === 'Home').id; localStorage.setItem('wcw-data-v1', JSON.stringify(s)); });
  await visit(m, '/app/add?type=reminder');
  await m.getByRole('group', { name: 'Who' }).getByRole('button').last().click();
  await m.getByRole('button', { name: 'Renew the passport' }).click();
  await m.getByRole('button', { name: 'In a year' }).click();
  await m.getByRole('button', { name: 'Add reminder' }).click();
  await m.waitForFunction(() => JSON.parse(localStorage.getItem('wcw-data-v1')).tasks.some((t) => t.title === 'Renew the passport'));
  const pass = await saved(m, 'Renew the passport');
  ok(!pass.assignee && await m.evaluate((id) => JSON.parse(localStorage.getItem('wcw-data-v1')).spaces.find((x) => x.id === id).kind, pass.spaceId) === 'personal', 'an idea for your own space leaves nobody from another one on it');

  const other = await m.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
    const home = s.spaces.find((x) => x.name === 'Home'), other = s.spaces.find((x) => x.id !== home.id && x.kind !== 'personal');
    s.tasks = s.tasks.filter((t) => t.spaceId !== home.id);
    s.tasks.push(
      { id: 'chimney', spaceId: home.id, title: 'Chimney sweep', due: '2027-02-20', done: false, createdAt: 0, remind: { days: 180, about: 'home' }, repeat: { every: 'month', interval: 12, start: '2027-02-20' } },
      { id: 'bulbs', spaceId: home.id, title: 'Buy light bulbs', due: '2027-02-10', done: false, createdAt: 0 },
    );
    s.activeSpaceId = other.id;
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
    return other.id;
  });
  await visit(m, '/app/reminders?r=chimney');
  await m.locator('.is-just-added').filter({ hasText: 'Chimney sweep' }).waitFor({ timeout: 4000 });
  ok(await m.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).activeSpaceId) === null, 'an alert about another space still shows its reminder');
  await m.evaluate((id) => { const s = JSON.parse(localStorage.getItem('wcw-data-v1')); s.activeSpaceId = id; localStorage.setItem('wcw-data-v1', JSON.stringify(s)); }, other);

  const mHome = await homeOf(m);
  await visit(m, `/app/space?id=${mHome}&tab=tasks`);
  const list = m.getByRole('listitem');
  await press(list.filter({ hasText: 'Buy light bulbs' }).getByRole('checkbox'));
  await m.getByText('Done: Buy light bulbs').first().waitFor();
  ok(!/all caught up/.test(await m.getByText('Done: Buy light bulbs').first().innerText()), 'not all caught up while a reminder is up');
  await m.waitForTimeout(900);
  await press(list.filter({ hasText: 'Chimney sweep' }).getByRole('checkbox'));
  await m.waitForTimeout(150);
  ok(await list.filter({ hasText: 'Chimney sweep' }).count() === 1 && (await saved(m, 'Chimney sweep')).due === '2028-02-20', 'a ticked reminder stays for its tick, like any to-do');
  await list.filter({ hasText: 'Chimney sweep' }).waitFor({ state: 'detached' });
  await m.reload();
  await m.getByTestId('reminders-door').waitFor();
  ok(await m.getByText('Since you last looked').count() === 0, 'and coming or going by itself is no news');
  await m.getByTestId('reminders-door').getByText('Don’t forget').click();
  await m.waitForURL(/\/app\/reminders/);
  await list.filter({ hasText: 'Chimney sweep' }).waitFor();
  ok(true, 'the row in a space opens the page on that space');

  const sheet = m.getByRole('dialog');
  await press(list.filter({ hasText: 'Chimney sweep' }).getByRole('button', { name: /^Chimney sweep/ }));
  await sheet.getByRole('button', { name: 'Every 3 months' }).click();
  ok(await sheet.getByRole('button', { name: '6 months before' }).count() === 0 && await sheet.getByRole('button', { name: 'A week before' }).getAttribute('aria-pressed') === 'true', 'a shorter rhythm drops a lead longer than itself');
  await sheet.getByRole('button', { name: 'Close' }).click();
  await m.context().close();

  // 8b. Which space, which topic, which date.
  const v = await open('2027-02-10T10:00:00+01:00');
  const box = v.getByRole('textbox', { name: 'What' });
  const setActive = (name) => v.evaluate((n) => { const s = JSON.parse(localStorage.getItem('wcw-data-v1')); s.activeSpaceId = n && s.spaces.find((x) => x.name === n).id; localStorage.setItem('wcw-data-v1', JSON.stringify(s)); }, name);
  await setActive('Home');
  await visit(v, '/app/add?type=reminder');
  await v.getByText('Everyone in Home sees it.').waitFor();
  await box.pressSequentially('Mammogram');
  ok(await v.getByText('Only you see it.').isVisible(), 'health you type yourself goes to your own space too');
  await v.getByRole('group', { name: 'Space' }).getByRole('button', { name: 'Home' }).click();
  await box.fill('');
  await v.getByRole('button', { name: 'Renew the passport' }).click();
  ok(await v.getByText('Everyone in Home sees it.').isVisible(), 'a space you picked stays, whatever idea comes after it');
  await box.fill('');
  await box.pressSequentially('Cardiologist');
  await v.getByRole('button', { name: 'In a year' }).click();
  await v.getByRole('button', { name: 'Add reminder' }).click();
  await v.waitForFunction(() => JSON.parse(localStorage.getItem('wcw-data-v1')).tasks.some((t) => t.title === 'Cardiologist'));
  ok(!(await saved(v, 'Cardiologist')).remind.about, 'the start of a word doesn’t decide the topic');

  await visit(v, '/app/reminders');
  await v.getByRole('button', { name: 'Health' }).click();
  await v.getByRole('button', { name: 'Eye test' }).click();
  await v.getByRole('dialog').getByRole('button', { name: '2 years ago or more' }).click();
  ok(await v.getByRole('dialog').getByText('On Today right away').isVisible(), 'every 2 years, last done 2 years ago or more: it is time now');
  await v.getByRole('dialog').getByRole('button', { name: 'A year ago', exact: true }).click();
  ok(await v.getByRole('dialog').getByText('Next time: 10 Feb 2028.').isVisible(), 'and a year ago means a year to go');

  const vOther = await v.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
    const home = s.spaces.find((x) => x.name === 'Home'), other = s.spaces.find((x) => x.id !== home.id && x.kind !== 'personal');
    s.tasks = [
      { id: 'later', spaceId: home.id, title: 'Chimney sweep', due: '2027-02-28', done: false, createdAt: 0, remind: { days: 30, later: '2027-02-17' } },
      { id: 'up', spaceId: home.id, title: 'Smoke alarm', due: '2027-02-20', done: false, createdAt: 0, remind: { days: 30 } },
      { id: 'over', spaceId: home.id, title: 'Renew the ID card', due: '2027-02-01', done: true, doneBy: 'me', doneAt: Date.UTC(2027, 0, 20, 12), createdAt: 0, remind: { days: 90 } },
      { id: 'there', spaceId: other.id, title: 'Trip insurance', due: '2027-06-01', done: false, createdAt: 0, remind: { days: 30 } },
    ];
    s.activeSpaceId = other.id;
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
    return { id: other.id, name: other.name, home: home.id };
  });
  const vRow = (t) => v.getByRole('listitem').filter({ hasText: t });
  const vForm = v.getByRole('dialog');
  // Changed on its own space's list while the filter is on another space: View still finds it.
  await visit(v, `/app/space?id=${vOther.home}&tab=tasks`);
  await press(vRow('Smoke alarm').getByRole('button', { name: /^Smoke alarm/ }));
  await vForm.getByRole('button', { name: '2 months before' }).click();
  await vForm.getByRole('button', { name: 'Save' }).click();
  await v.getByRole('button', { name: 'View' }).click();
  await v.waitForURL(/\/app\/reminders/);
  await v.locator('.is-just-added').filter({ hasText: 'Smoke alarm' }).waitFor({ timeout: 4000 });
  ok(true, 'View after a change shows the reminder, also when the page was on another space');

  // Opened from an alert on All: the first space you pick is yours.
  await setActive(null);
  await visit(v, '/app/reminders?r=up');
  await v.locator('.is-just-added').filter({ hasText: 'Smoke alarm' }).waitFor({ timeout: 4000 });
  await v.locator('main').getByRole('button', { name: vOther.name }).first().click();
  await vRow('Smoke alarm').waitFor({ state: 'detached' });
  await v.waitForTimeout(300);
  ok(await vRow('Trip insurance').count() === 1 && await vRow('Smoke alarm').count() === 0, 'after an alert, the first space you pick stays picked');
  await setActive(null);
  await visit(v, '/app/reminders');

  // Two in one month: both light up.
  await v.getByRole('button', { name: /^February: / }).click();
  await v.waitForFunction(() => document.querySelectorAll('.is-just-added').length === 2);
  ok(true, 'a tapped month lights up everything that hangs there');

  await press(vRow('Chimney sweep').getByRole('button', { name: /^Chimney sweep/ }));
  await vForm.getByText('Quiet until 17 Feb, then on Today until it’s done.').waitFor();
  ok(true, 'put off for a week: changing it says the day it is back');
  await vForm.getByRole('button', { name: 'Close' }).click();

  // Over, then a new date: it comes round again.
  await press(vRow('Renew the ID card').getByRole('button', { name: /^Renew the ID card/ }));
  await vForm.getByRole('button', { name: 'Save' }).waitFor();
  ok(await vForm.getByText(/on Today/i).count() === 0, 'one that is over promises nothing');
  await vForm.getByRole('button', { name: 'In a year' }).click();
  await vForm.getByRole('button', { name: 'Save' }).click();
  await v.locator('section[aria-labelledby="remind-later"]').getByText('Renew the ID card').waitFor();
  const card = await saved(v, 'Renew the ID card');
  ok(!card.done && card.due === '2028-02-10' && card.remind.last === '2027-01-20', 'a new date opens it again and remembers when it was done');
  await v.context().close();

  // 9. Before the first one, Today offers ideas; put away, they stay away.
  const q = await open('2027-02-10T10:00:00+01:00');
  const start = q.getByTestId('remind-start');
  await start.waitFor();
  await start.getByRole('button', { name: 'Not now' }).click();
  await start.waitFor({ state: 'detached' });
  await q.reload();
  await q.locator('main .today-widget').first().waitFor();
  ok(await start.count() === 0, 'the ideas on Today can be put away for good');
  await q.context().close();

  // 10. Small phones, long words, reduced motion.
  await Promise.all(['en', 'cs', 'pl', 'uk', 'bg'].map(async (lang) => {
    const n = await open('2027-02-10T10:00:00+01:00', { viewport: { width: 320, height: 640 } });
    await n.evaluate((l) => localStorage.setItem('wcw-prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('wcw-prefs') || '{}'), language: l })), lang);
    await n.evaluate(() => {
      const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
      for (const [i, about] of ['car', 'health', 'home', 'papers', 'money', 'pets', 'people'].entries()) s.tasks.push({ id: `far-${i}`, spaceId: s.spaces[1].id, title: `A long name for number ${i}`, due: `2027-${String(3 + i).padStart(2, '0')}-22`, done: false, createdAt: 0, remind: { days: i ? 14 : 60, about }, repeat: { every: 'month', interval: 24, start: `2027-${String(3 + i).padStart(2, '0')}-22` } });
      s.tasks.push({ id: 'far-late', spaceId: s.spaces[1].id, title: 'One that is late', due: '2027-01-22', done: false, createdAt: 0, remind: { days: 30, about: 'car' } });
      localStorage.setItem('wcw-data-v1', JSON.stringify(s));
    });
    await n.goto(B + '/app/reminders');
    await n.locator('.year-tag').first().waitFor();
    const cut = () => n.evaluate(() => {
      const out = [];
      if (document.documentElement.scrollWidth > innerWidth) out.push('page is wider than the phone');
      for (const el of document.querySelectorAll('.year-name, .idea-topic-name, li span, [role="dialog"] button span, [role="dialog"] label')) {
        const r = el.getBoundingClientRect();
        if (r.width && !el.closest('.chip-strip') && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow !== 'visible') out.push(el.textContent);
      }
      for (const el of document.querySelectorAll('main .meta-part')) if (el.scrollWidth > el.clientWidth + 1) out.push(el.textContent); // cut at the edge, no "…"
      return out;
    });
    const page = await cut();
    ok(page.length === 0, `${lang}: the page fits a 320 px phone ${page.join(' | ')}`);
    ok(await n.evaluate(() => getComputedStyle(document.querySelector('.year-tag')).animationName) === 'none', `${lang}: with less motion the labels hang still`);
    await n.goto(B + '/app/add');
    await n.locator('.idea-row, main button').first().waitFor();
    const add = await cut();
    ok(add.length === 0, `${lang}: Add fits too ${add.join(' | ')}`);
    await n.context().close();
  }));

  ok(errors.length === 0, 'no page errors ' + errors.join('; '));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
