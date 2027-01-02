// "Pick day" (WCW-269), beta build only (NEXT_PUBLIC_DROP_IT_IN=beta NEXT_PUBLIC_LOW_BATTERY=beta): the field behind it is
// no longer part of a page's first load. So: no page asks for it before it starts; while it is on its way its place is
// kept and the screen stays; a download that fails is tried again; once the app has been opened it also works offline; and
// a day is chosen as before when a question is answered, when tasks move and in Drop it in, on a phone and on a computer.
//   BASE_URL=http://localhost:3000 node e2e/pick-day.cjs
const fs = require('fs');
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const { appCached } = require('./offline-ready.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const NOW = new Date('2027-03-10T09:00:00+01:00'); // a Wednesday
const PHONE = devices['iPhone 13'], COMPUTER = { viewport: { width: 1280, height: 900 } };
/** Words only the code of the date field has, of the searchable list behind a space's name, and of Node's Buffer. */
const FIELD = '@astryx.dateInput.closeCalendar', LIST = '@astryx.selector', BUFFER = 'must be a Buffer';

const store = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')));
const shot = async (p, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: `${SHOTS}/pick-day-${name}.png` }); } };
const ask = (p) => p.getByTestId('asked-card'), field = (root) => root.locator('.astryx-date-input'), waiting = (root) => root.locator('.astryx-skeleton');
/** The day Jamie's task has now. */
const binsDue = async (p) => (await store(p)).tasks.find((t) => t.id === 'q-t').due;
const pick = (root) => root.getByRole('button', { name: 'Pick day' });

/** Today with the sample planner, a question from Jamie about a task, and two tasks that can wait. */
async function open(b, opts) {
  const ctx = await quiet(b, { ...opts, locale: 'en-GB', timezoneId: 'Europe/Prague' });
  const p = await ctx.newPage(), errors = [];
  p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.clock.setFixedTime(NOW);
  await p.goto(`${B}/app`);
  await p.getByRole('button', { name: /demo data/i }).click();
  await p.waitForSelector('main .today-widget');
  await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1')), home = s.spaces.find((x) => x.members.some((m) => m.id === 'demo-jamie')).id, now = Date.now();
    for (const [id, title, due] of [['q-t', 'Take the bins out'], ['w-1', 'Vacuum the living room', '2027-03-10'], ['w-2', 'Return the parcel', '2027-03-10']]) s.tasks.push({ id, spaceId: home, title, due, assignee: due && 'me', done: false, createdAt: now });
    s.asks = [{ id: 'a-t', spaceId: home, kind: 'task', items: ['q-t'], by: 'demo-jamie', at: now }];
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
  });
  await p.reload();
  await ask(p).waitFor();
  return { ctx, p, errors };
}

/** A day in the field: a phone's own picker writes it in, on a computer it is a tap in the calendar, a month further. */
async function choose(p, root, onPhone) {
  if (onPhone) return root.locator('input[type="date"]').fill('2027-04-02');
  await root.getByRole('button', { name: 'Open calendar' }).click();
  const cal = p.getByRole('dialog').filter({ has: p.getByRole('grid') });
  await cal.getByRole('button', { name: /next/i }).first().click();
  await cal.getByRole('gridcell').getByText('2', { exact: true }).first().click();
}

/** What each page's own HTML asks for. */
async function firstLoad(b) {
  const files = new Map(), p = await b.newPage();
  const text = async (path) => files.get(path) ?? files.set(path, await (await p.request.get(B + path)).text()).get(path);
  for (const page of ['/', '/t', '/privacy', '/app']) {
    const named = [...new Set((await text(page)).match(/\/_next\/static\/chunks\/[\w.~-]+\.js/g))];
    const has = [];
    for (const f of named) for (const w of [BUFFER, FIELD, LIST]) if ((await text(f)).includes(w)) has.push(`${f}: ${w}`);
    ok(named.length > 5 && !has.length, `${page} starts without Node's Buffer, the date field and the list of spaces (${named.length} scripts looked at) ${has.join(' | ')}`);
  }
  // Nor does a page fetch Node's Buffer later: every script the app's pages name and those can ask for, the accounts' too.
  const appPages = JSON.parse(/const APP_PAGES = (\[.*?\]);/.exec(await text('/sw.js'))[1]);
  const todo = (await Promise.all(appPages.map(text))).flatMap((html) => html.match(/static\/chunks\/[\w.~-]+\.js/g)), all = new Set(todo);
  while (todo.length) for (const f of (await text(`/_next/${todo.pop()}`)).match(/static\/chunks\/[\w.~-]+\.js/g) ?? []) if (!all.has(f)) { all.add(f); todo.push(f); }
  const buffers = [...all].filter((f) => files.get(`/_next/${f}`).includes(BUFFER));
  ok(appPages.length > 10 && all.size > 50 && !buffers.length, `and nothing the app fetches later holds it (${all.size} scripts) ${buffers.join(' | ')}`);
  await p.close();
}

/** A poor connection: everything arrives but the field's own code, until `back()`. */
async function withoutField(p) {
  let isCut = true, refused = 0;
  await p.route('**/_next/static/chunks/*.js', async (r) => {
    try {
      const res = await r.fetch(), body = await res.text();
      if (!isCut || !body.includes(FIELD)) return await r.fulfill({ response: res, body });
      refused++;
      await r.abort();
    } catch { /* still on its way when the phone was closed */ }
  });
  return { back: () => { isCut = false; }, refused: () => refused };
}

/** The field's files can't be had at first: its place is kept, nothing breaks, and it comes as soon as it can. */
async function slow(b) {
  const { ctx, p, errors } = await open(b, { ...PHONE, serviceWorkers: 'block' });
  const net = await withoutField(p);
  await p.reload();
  await ask(p).waitFor();
  await ask(p).getByRole('button', { name: 'Change', exact: true }).click();
  await pick(ask(p)).click();
  await waiting(ask(p)).waitFor();
  await p.waitForTimeout(600); // the card has made its room
  const place = await waiting(ask(p)).boundingBox(), tall = (await ask(p).boundingBox()).height;
  ok(net.refused() > 0 && !(await field(ask(p)).count()), `its files can’t be had (${net.refused()} tries): the place is kept`);
  await shot(p, 'waiting');
  const days = ask(p).getByRole('group', { name: 'Quick days' }).getByRole('button');
  ok(await days.count() === 8 && (await days.evaluateAll((all) => all.every((d) => !d.disabled && d.ariaDisabled !== 'true'))), 'and the seven days beside it can still be tapped');
  ok(await ask(p).getByRole('status').filter({ hasText: 'Loading…' }).count() === 1, 'and a screen reader hears that it is loading');
  net.back();
  await field(ask(p)).waitFor();
  const now = await field(ask(p)).boundingBox();
  ok(Math.abs(now.y - place.y) < 1 && Math.abs(now.height - place.height) < 1 && Math.abs((await ask(p).boundingBox()).height - tall) < 1, `then it comes by itself, into its place: nothing moved (${place.height} px tall before, ${now.height} after)`);
  await shot(p, 'here');
  await choose(p, ask(p), true);
  await ask(p).waitFor({ state: 'hidden' });
  ok(await binsDue(p) === '2027-04-02', 'and it takes a day');
  const other = errors.filter((e) => !/chunk/i.test(e)); // the Add sheet, loaded ahead, says that its file didn't come
  ok(!other.length, `no page errors ${other.join(' | ')}`);
  await ctx.close();
}

/** Opened on another screen on a poor connection: the Add form, which has the same field, gets ready there and its files come only in part. */
async function fromElsewhere(b) {
  const { ctx, p, errors } = await open(b, { ...PHONE, serviceWorkers: 'block' });
  const net = await withoutField(p);
  await p.goto(`${B}/app/calendar`);
  for (let i = 0; i < 100 && !net.refused(); i++) await p.waitForTimeout(100);
  await p.waitForTimeout(500); // the other files of the form are in by now
  await p.getByRole('navigation').getByRole('link', { name: 'Today' }).first().click();
  await ask(p).getByRole('button', { name: 'Change', exact: true }).click();
  await pick(ask(p)).click();
  await waiting(ask(p)).waitFor();
  net.back();
  await field(ask(p)).waitFor();
  ok(net.refused() > 0, `from another screen, where the form’s files came only in part (${net.refused()} tries): the field still comes`);
  const other = errors.filter((e) => !/chunk/i.test(e)); // the form says that its file didn't come
  ok(!other.length, `no page errors ${other.join(' | ')}`);
  await ctx.close();
}

/** Opened once, then no network at all. */
async function offline(b) {
  const { ctx, p, errors } = await open(b, PHONE);
  ok(await appCached(p), 'the app is on the phone');
  await ctx.setOffline(true);
  await p.reload();
  await ask(p).waitFor();
  await ask(p).getByRole('button', { name: 'Change', exact: true }).click();
  await pick(ask(p)).click();
  await field(ask(p)).waitFor();
  await choose(p, ask(p), true);
  await ask(p).waitFor({ state: 'hidden' });
  ok(await binsDue(p) === '2027-04-02', 'offline “Pick day” opens and takes a day');
  ok(!errors.length, `no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

/** The three places that ask for a day. */
async function everywhere(b, name, opts, onPhone) {
  const { ctx, p, errors } = await open(b, opts);
  await ask(p).getByRole('button', { name: 'Change', exact: true }).click();
  await pick(ask(p)).click();
  await choose(p, ask(p), onPhone);
  await ask(p).waitFor({ state: 'hidden' });
  ok(await binsDue(p) === '2027-04-02', `${name}: “I can do it on” any day`);

  await p.getByTestId('low-battery').click();
  const low = p.getByTestId('low-card');
  await low.getByRole('button', { name: 'Choose the tasks and the day' }).click();
  await pick(low).click();
  await field(low).waitFor();
  await choose(p, low, onPhone);
  await low.getByText(/Fri 2 Apr/).first().waitFor();
  ok(true, `${name}: tasks that wait can go to any day`);

  await p.getByRole('button', { name: 'Add', exact: true }).first().click();
  const line = p.getByRole('textbox', { name: 'Type it in a few words' }), sheet = p.getByRole('dialog').filter({ has: line });
  await line.waitFor();
  await p.waitForTimeout(500);
  await line.fill('pizza Fri 7pm?');
  await pick(sheet).click();
  await field(sheet).waitFor();
  await choose(p, sheet, onPhone);
  await sheet.getByTestId('drop-card').getByText(/Fri 2 Apr/).waitFor();
  await sheet.getByRole('button', { name: 'Add and ask' }).click();
  await p.getByText(/“Pizza” added/).first().waitFor();
  ok(new Date((await store(p)).events.at(-1).start).toISOString() === '2027-04-02T17:00:00.000Z', `${name}: and a dropped line too`);
  ok(!errors.length, `${name}: no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

(async () => {
  const b = await chromium.launch();
  await firstLoad(b);
  await slow(b);
  await fromElsewhere(b);
  await offline(b);
  await everywhere(b, 'phone', PHONE, true);
  await everywhere(b, 'computer', COMPUTER, false);
  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
