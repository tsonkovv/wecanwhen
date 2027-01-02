// Drop it in (WCW-259), beta build only (NEXT_PUBLIC_DROP_IT_IN=beta): one line in Add becomes a card (plan, task,
// shopping, poll, cost); type, day and name are one tap to put right; nothing is saved before the card's button and no
// request carries the words; what was added reads back on Today and in the space. Then the other side: five questions,
// each answered with one tap, and Undo. Czech, Polish, Ukrainian and Bulgarian fit at 320 px, two of them also at 390.
// With DROP_OFF=1 it checks a normal build instead: the old Add and no questions on Today.
//   BASE_URL=http://localhost:3000 node e2e/drop.cjs
const fs = require('fs');
const { chromium, devices } = require('playwright');
const { quiet, WIDEST } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const NOW = new Date('2027-03-10T09:00:00+01:00'); // a Wednesday
const LINE = 'Type it in a few words';

const store = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')));
const count = (s) => ['events', 'tasks', 'shopping', 'polls', 'expenses', 'asks'].map((k) => (s[k] ?? []).length).join('/');
const shot = async (p, name) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await p.waitForTimeout(400);
  await p.screenshot({ path: `${SHOTS}/drop-${name}.png` });
};
/** What it says, without the marks that keep a time on one line. */
const says = async (el) => (await el.innerText()).replace(/\u2060/g, '').replace(/\u00a0/g, ' ');
const ask = (p) => p.getByTestId('asked-card');

async function open(b, opts, lang) {
  const ctx = await quiet(b, { ...opts, locale: 'en-GB', timezoneId: 'Europe/Prague' });
  const p = await ctx.newPage(), errors = [], sent = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('request', (r) => sent.push(`${r.url()} ${r.postData() ?? ''}`));
  await p.clock.setFixedTime(NOW);
  await p.goto(`${B}/app`);
  await p.getByRole('button', { name: /demo data/i }).click();
  await p.waitForSelector('main .today-widget');
  if (lang) {
    await p.evaluate((l) => { const x = JSON.parse(localStorage.getItem('wcw-prefs') || '{}'); localStorage.setItem('wcw-prefs', JSON.stringify({ ...x, language: l })); }, lang);
    await p.reload();
    await p.waitForSelector('main .today-widget');
  }
  return { ctx, p, errors, sent };
}

/** Five questions from Jamie, one of each kind. */
const seed = (p) => p.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
  const home = s.spaces.find((x) => x.members.some((m) => m.id === 'demo-jamie')).id, now = Date.now(), H = 3_600_000;
  const day = new Date(now + 48 * H); day.setHours(19, 0, 0, 0);
  s.events.push({ id: 'q-e', spaceId: home, title: 'Pizza', start: +day, end: +day + 2 * H, allDay: false, rsvp: { 'demo-jamie': 'going' } });
  s.tasks.push({ id: 'q-t', spaceId: home, title: 'Take the bins out', done: false, createdAt: now });
  s.shopping.push({ id: 'q-s', spaceId: home, title: 'Oat milk', qty: '2', done: false, createdAt: now });
  s.expenses.push({ id: 'q-c', spaceId: home, title: 'Rent', paidBy: 'demo-jamie', currency: 'EUR', totalMinor: 90000, date: '2027-03-10', shares: [{ memberId: 'me', amountMinor: 45000 }, { memberId: 'demo-jamie', amountMinor: 45000 }] });
  s.polls.push({ id: 'q-p', spaceId: home, question: 'Cinema or theatre?', createdAt: now, options: [{ id: 'o1', label: 'Cinema', votes: [] }, { id: 'o2', label: 'Theatre', votes: [] }] });
  s.asks = [['event', 'q-e'], ['task', 'q-t'], ['shopping', 'q-s'], ['expense', 'q-c'], ['poll', 'q-p']].map(([kind, id], i) => ({ id: `a-${i}`, spaceId: home, kind, items: [id], by: 'demo-jamie', at: now }));
  localStorage.setItem('wcw-data-v1', JSON.stringify(s));
  return home;
});

async function off(b) {
  const { p, errors } = await open(b, devices['iPhone 13']);
  await seed(p);
  await p.reload();
  await p.waitForSelector('main .today-widget');
  ok(!(await ask(p).count()) && !(await p.getByTestId('my-asks').count()), 'a normal build shows no questions on Today');
  await p.getByRole('button', { name: 'Add', exact: true }).first().click();
  await p.getByRole('dialog').getByRole('button', { name: /^Plan/ }).waitFor();
  ok(!(await p.getByRole('textbox', { name: LINE }).count()), 'and Add is as it was, without the line');
  ok(!errors.length, `no page errors ${errors.join(' | ')}`);
}

async function type(b) {
  const { ctx, p, errors, sent } = await open(b, devices['iPhone 13']);
  const card = p.getByTestId('drop-card'), box = p.getByRole('textbox', { name: LINE }), sheet = p.getByRole('dialog').filter({ visible: true }).last();
  const kinds = p.getByRole('group', { name: 'What it is' });
  const add = async () => { await p.getByRole('button', { name: 'Add', exact: true }).first().click(); await box.waitFor(); await p.waitForTimeout(500); };
  const is = async (line, kind, facts) => {
    await box.fill(line);
    await p.locator(`[data-testid="drop-card"][data-kind="${kind}"]`).waitFor({ timeout: 3000 }).catch(() => {});
    ok(await card.getAttribute('data-kind') === kind && facts.test(await says(card)), `“${line}” → ${kind}: ${(await says(card)).replace(/\n+/g, ' / ')}`);
  };

  const before = count(await store(p));
  await add();
  ok(await sheet.getByRole('button', { name: 'Note' }).isVisible(), 'one tap on Add: the line on top, every type below it');
  await shot(p, 'empty');
  await is('pizza Fri?', 'event', /Pizza[\s\S]*Fri 12 Mar · 19:00–21:00/);
  ok(!(await sheet.getByRole('button', { name: 'Note' }).count()), 'the types to pick from make room for the card');
  await shot(p, 'plan');
  await is('bins Sun', 'task', /Bins[\s\S]*Sun 14 Mar/);
  await is('milk', 'shopping', /Milk[\s\S]*On the shopping list/);
  await is('mum birthday 12th', 'event', /Mum birthday[\s\S]*Fri 12 Mar · All day/);
  await is('pay rent 4500', 'expense', /Rent[\s\S]*2,250 each/);
  ok(await sheet.getByRole('textbox', { name: 'Amount' }).inputValue() === '4500', 'with its amount');
  await is('cinema Fri or Sat?', 'poll', /Cinema\?/);
  ok(/Fri 12 Mar/.test(await sheet.getByRole('textbox', { name: 'Option 1' }).inputValue()), 'a poll about days has them as answers');
  ok(count(await store(p)) === before, 'nothing is saved while it is only typed');
  await box.press('Enter');
  ok(count(await store(p)) === before, 'nor by Enter');

  await sheet.getByRole('textbox', { name: 'Option 1' }).press('Enter');
  await is('pay rent 4500', 'expense', /2,250 each/);
  await sheet.getByRole('textbox', { name: 'Amount' }).press('Enter');
  ok(await card.isVisible() && count(await store(p)) === before, 'nor by Enter in a poll’s answer or in the amount');

  // One tap each: another type, another day. The name: tap it and type.
  await is('bins Sun', 'task', /Sun 14 Mar/);
  await kinds.getByRole('button', { name: 'Shopping' }).click();
  ok(await card.getAttribute('data-kind') === 'shopping', 'wrong type: one tap');
  await kinds.getByRole('button', { name: 'Task' }).click();
  await sheet.getByRole('group', { name: 'Quick days' }).getByRole('button', { name: 'Sat 13' }).click();
  ok(/Sat 13 Mar/.test(await says(card)), 'wrong day: one tap');
  await card.getByRole('button', { name: /^Change the name/ }).click();
  const name = sheet.getByRole('textbox', { name: 'Name' });
  await name.press('End');
  await p.keyboard.type(' and glass');
  ok(await name.inputValue() === 'Bins and glass', 'the name takes one letter after another');
  await name.press('Enter');
  ok(/Bins and glass/.test(await says(card)) && count(await store(p)) === before, 'wrong name: tap it and type, still nothing saved');
  await sheet.getByRole('button', { name: 'Add and ask' }).click();
  await p.getByText('“Bins and glass” added. Jamie gets asked.').first().waitFor();
  let s = await store(p);
  const bins = s.tasks.at(-1);
  ok(bins.title === 'Bins and glass' && bins.due === '2027-03-13' && s.asks.at(-1).items[0] === bins.id && s.asks.at(-1).by === 'me', 'confirmed: the task is there with its day, and Jamie is asked');
  await p.getByRole('button', { name: 'Undo' }).click();
  await p.waitForTimeout(300);
  ok(count(await store(p)) === before, 'Undo takes the task and the question back');

  // Three things in a row; each reads back under the same name.
  for (const [line, said] of [['Ramen Fri 7pm', '“Ramen” added. Jamie gets asked.'], ['oat milk, eggs', '“Oat milk, Eggs” added. Jamie gets asked.'], ['rent 4500', '“Rent” added. Jamie gets asked.']]) {
    await add();
    await box.fill(line);
    await sheet.getByRole('button', { name: 'Add and ask' }).click();
    await p.getByText(said).first().waitFor();
    await box.waitFor({ state: 'hidden' });
  }
  s = await store(p);
  ok(s.asks.length === 3 && s.events.at(-1).title === 'Ramen' && s.events.at(-1).rsvp?.me === 'going', 'a plan I ask about has my own yes');
  ok(new URL(p.url()).pathname.replace(/\/$/, '') === '/app', 'adding three things never left Today');
  const mine = p.getByTestId('my-asks');
  await mine.waitFor();
  for (const t of ['Ramen', 'Oat milk, Eggs', 'Rent']) ok(await mine.getByText(t, { exact: true }).isVisible(), `Today shows it back: ${t}`);
  ok(/Waiting for Jamie/.test(await mine.innerText()), 'and who hasn’t answered');
  await shot(p, 'you-asked');

  // Asking turned off stays off for that kind, on this phone; a question mark asks all the same.
  await add();
  await box.fill('bread');
  await sheet.getByRole('switch', { name: 'Ask Jamie' }).click();
  await sheet.getByRole('button', { name: 'Add to list' }).click();
  await p.getByText('Added “Bread”').first().waitFor();
  ok((await store(p)).asks.length === 3, 'with Ask off nobody is asked');
  await box.waitFor({ state: 'hidden' });
  await add();
  await box.fill('butter');
  ok(!(await sheet.getByRole('switch', { name: 'Ask Jamie' }).isChecked()), 'the next thing to buy doesn’t ask either');
  await box.fill('butter?');
  ok(await sheet.getByRole('switch', { name: 'Ask Jamie' }).isChecked(), 'a question mark does');
  await box.fill('dentist Thu 8:30');
  await sheet.getByRole('button', { name: 'More options' }).click();
  const form = p.getByRole('dialog', { name: 'New plan' });
  await form.waitFor();
  ok(/Dentist/.test(await form.getByRole('textbox').first().inputValue()) && /11 Mar/.test(await form.innerText()), 'More options opens the whole form, filled in');
  ok(/it goes out as a question/.test(await form.innerText()), 'and says that it still asks');
  // Back to the card and on again (WCW-268): what was typed in the form is still there, until the card holds something else.
  const what = form.getByRole('textbox').first(), forward = async () => { await sheet.getByRole('button', { name: 'More options' }).click(); await form.waitFor(); await p.waitForTimeout(600); };
  const backToCard = async () => { await form.getByRole('button', { name: 'Back to all choices' }).click(); await form.waitFor({ state: 'hidden' }); await p.waitForTimeout(600); };
  await p.waitForTimeout(600);
  await what.fill('Dentist, both kids');
  await backToCard();
  ok(await box.inputValue() === 'dentist Thu 8:30', 'Back shows the card with its line');
  await sheet.getByRole('switch', { name: 'Ask Jamie' }).click();
  await forward();
  ok(await what.inputValue() === 'Dentist, both kids', `More options again: the words typed there are kept (“${await what.inputValue()}”)`);
  ok(!/it goes out as a question/.test(await form.innerText()), 'also when asking was turned off on the card meanwhile');
  await backToCard();
  await sheet.getByRole('switch', { name: 'Ask Jamie' }).click();
  await box.fill('vet Thu 9:30');
  await forward();
  ok(/^Vet$/i.test(await what.inputValue()), `another line opens as it was read, not with the old words (“${await what.inputValue()}”)`);
  await backToCard();
  await box.fill('');
  await sheet.getByText('Plan', { exact: true }).click();
  await form.waitFor();
  ok(await what.inputValue() === '', 'and a plan picked from the types is an empty one');
  await p.waitForTimeout(600);
  await backToCard();
  await box.fill('dentist Thu 8:30');
  await forward();
  const asksNow = (await store(p)).asks.length;
  await form.getByRole('button', { name: 'Add plan' }).click();
  await form.waitFor({ state: 'hidden' });
  s = await store(p);
  ok(s.events.at(-1).title === 'Dentist' && s.asks.length === asksNow + 1 && s.asks.at(-1).items[0] === s.events.at(-1).id, 'added from there it asks as it would have from the card');
  const leaked = sent.filter((x) => /ramen|oat(\s|%20|\+)milk|dentist|glass|4500|birthday/i.test(x));
  ok(!leaked.length, `no request carried the words (${sent.length} looked at)`);
  ok(!errors.length, `no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

async function answer(b) {
  const { ctx, p, errors } = await open(b, devices['iPhone 13']);
  const home = await seed(p);
  await p.reload();
  await ask(p).waitFor();
  const took = [], left = async (kind) => { for (const t = Date.now(); Date.now() - t < 5000; await p.waitForTimeout(20)) if (!(await p.locator(`[data-testid="asked-card"][data-kind="${kind}"]`).count())) return; throw new Error('FAIL: still asks about the ' + kind); };
  const one = async (kind, name) => {
    ok(await ask(p).getAttribute('data-kind') === kind, `Jamie asks (${kind}): ${(await says(ask(p))).replace(/\n+/g, ' / ')}`);
    await shot(p, `asked-${kind}`);
    const t = Date.now();
    await ask(p).getByRole('button', { name, exact: true }).click();
    await left(kind);
    took.push(Date.now() - t);
  };
  // Another question, sooner than this one, comes in while I read: mine stays under my thumb.
  const other = await ctx.newPage();
  await other.goto(`${B}/robots.txt`);
  await other.evaluate((spaceId) => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1')), start = +new Date('2027-03-10T18:00:00+01:00');
    s.events.push({ id: 'q-n', spaceId, title: 'Coffee', start, end: start + 3_600_000, allDay: false, rsvp: { 'demo-jamie': 'going' } });
    s.asks.push({ id: 'a-n', spaceId, kind: 'event', items: ['q-n'], by: 'demo-jamie', at: start - 1000 });
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
  }, home);
  await ask(p).getByText(/5 more after this/).waitFor();
  ok(/Pizza/.test(await says(ask(p))), 'a sooner question that comes in doesn’t take the place of the one in front of me');
  await other.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
    localStorage.setItem('wcw-data-v1', JSON.stringify({ ...s, events: s.events.filter((e) => e.id !== 'q-n'), asks: s.asks.filter((a) => a.id !== 'a-n') }));
  });
  await ask(p).getByText(/4 more after this/).waitFor();
  await other.close();
  await one('event', 'Yes');
  ok((await store(p)).events.find((e) => e.id === 'q-e').rsvp.me === 'going', 'one tap: I’m going');
  ok(await p.getByText('“Pizza”: Yes. Jamie will see it.').first().isVisible(), 'it says what I answered and who sees it');
  await p.getByRole('button', { name: 'Undo' }).click();
  await p.locator('[data-testid="asked-card"][data-kind="event"]').waitFor();
  ok(!(await store(p)).events.find((e) => e.id === 'q-e').rsvp.me, 'Undo: the question is back, unanswered');
  await ask(p).getByRole('button', { name: 'Change', exact: true }).click();
  await shot(p, 'asked-change');
  await ask(p).getByRole('button', { name: /–/ }).first().click();
  await left('event');
  const offer = (await store(p)).asks.at(-1);
  ok(offer.by === 'me' && offer.items[0] === 'q-e' && offer.end > offer.start && (await store(p)).events.find((e) => e.id === 'q-e').start !== offer.start, 'Change: a free time is one more tap, and the plan waits for Jamie’s yes');
  await one('task', 'Yes');
  ok((await store(p)).tasks.find((x) => x.id === 'q-t').assignee === 'me', 'yes to a task: it is mine');
  await one('shopping', 'No');
  await one('expense', 'Yes');
  await one('poll', 'Theatre');
  const s = await store(p);
  ok(s.polls.find((x) => x.id === 'q-p').options[1].votes.includes('me'), 'a poll is answered by its answer');
  ok(s.asks.find((a) => a.id === 'a-2').answers.me === 'no' && s.asks.find((a) => a.id === 'a-3').answers.me === 'yes', 'no to the shopping and yes to the cost are kept');
  ok(!(await ask(p).count()), 'five answers, and the card is gone');
  ok(Math.max(...took) < 2000, `each answer: one tap, then the next question (${took.join(', ')} ms)`);
  await p.goto(`${B}/app/space?id=${home}&tab=tasks`);
  await p.getByText('Take the bins out').first().waitFor();
  ok(!errors.length, `no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

/** Whole words on the card and the question, and nothing wider than a small phone. */
async function fits(b, lang, [plan, poll], add, width = 320, textSize = undefined) {
  const { ctx, p, errors } = await open(b, { ...devices['iPhone 13'], viewport: { width, height: width === 320 ? 640 : 844 } }, lang);
  const cut = (root) => p.evaluate((sel) => [...document.querySelectorAll(`${sel} button, ${sel} .astryx-text`)].filter((el) => el.offsetParent && !el.closest('.chip-strip') && [el, ...el.querySelectorAll('*')].some((x) => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflowX !== 'visible')).map((el) => el.innerText.slice(0, 40)), root);
  if (textSize) await p.evaluate((v) => { const x = JSON.parse(localStorage.getItem('wcw-prefs') || '{}'); localStorage.setItem('wcw-prefs', JSON.stringify({ ...x, textSize: v })); }, textSize);
  await p.getByRole('button', { name: add, exact: true }).first().click();
  const box = p.getByRole('dialog').filter({ visible: true }).getByRole('textbox').first();
  await box.waitFor();
  if (!textSize) for (const [line, kind] of [[plan, 'event'], [poll, 'poll']]) {
    await box.fill(line);
    await p.locator(`[data-testid="drop-card"][data-kind="${kind}"]`).waitFor({ timeout: 3000 });
    await p.waitForTimeout(300);
    await shot(p, `${lang}-${kind}`);
    const c = await cut('dialog[open]');
    ok(!c.length && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${lang}: “${line}” is a ${kind} and fits ${width} px ${c.join(' | ')}`);
  }
  await seed(p);
  await p.reload();
  await ask(p).waitFor();
  for (const kind of ['event', 'task', 'shopping', 'expense', 'poll']) {
    await p.locator(`[data-testid="asked-card"][data-kind="${kind}"]`).waitFor();
    await ask(p).locator('button[aria-expanded]').click();
    await p.waitForTimeout(400);
    await shot(p, `${lang}-asked-${kind}`);
    const c = await cut('[data-testid="asked-card"]');
    ok(!c.length && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${lang}: the question about a ${kind} fits ${width} px ${c.join(' | ')}`);
    await ask(p).locator(kind === 'poll' ? '[role=group] > button' : '.asked-answers button').first().click();
  }
  ok(!errors.length, `${lang}: no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

(async () => {
  const b = await chromium.launch(WIDEST);
  if (process.env.DROP_OFF) await off(b);
  else if (process.env.DROP_ONLY === 'answer') await answer(b);
  else if (process.env.DROP_ONLY === 'large') await Promise.all([['cs', 'Přidat'], ['pl', 'Dodaj'], ['uk', 'Додати'], ['bg', 'Добави']].map(([lang, add]) => fits(b, lang, [], add, 320, 'xl')));
  else {
    await Promise.all([type(b), answer(b)]);
    await Promise.all([fits(b, 'cs', ['Večeře v pátek v 19?', 'kino nebo divadlo?'], 'Přidat'), fits(b, 'pl', ['Kolacja w piątek o 19?', 'kino czy teatr?'], 'Dodaj')]);
    await Promise.all([fits(b, 'uk', ['Вечеря 19:00?', 'кіно чи театр?'], 'Додати'), fits(b, 'bg', ['Вечеря 19:00?', 'кино или театър?'], 'Добави')]);
    await Promise.all([fits(b, 'pl', ['Kolacja w piątek o 19?', 'kino czy teatr?'], 'Dodaj', 390), fits(b, 'uk', ['Вечеря 19:00?', 'кіно чи театр?'], 'Додати', 390)]);
    await Promise.all([['cs', 'Přidat'], ['pl', 'Dodaj'], ['uk', 'Додати'], ['bg', 'Добави']].map(([lang, add]) => fits(b, lang, [], add, 320, 'xl')));
  }
  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
