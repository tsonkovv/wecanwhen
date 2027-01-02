// Kept plans (WCW-159): after a shared plan has passed, Today asks once "Did it happen?".
// Yes: a celebration and the kept count; No: no guilt, one tap to a new time with the same title.
// Runs with the accounts build (scripts/e2e-cloud.mjs): once somebody has joined, "Today together" asks instead (day-together.cjs).
//   BASE_URL=http://localhost:3000 node e2e/kept.cjs
const { chromium, devices } = require('playwright');
const { namesOnly } = require('./names-only.cjs');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

const addPast = (p, title, hoursAgo) => p.evaluate(([title, h]) => {
  const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
  const crew = s.spaces.find((x) => x.members.length > 2);
  const end = Date.now() - h * 3600e3;
  s.events.push({ id: 'past-' + h, spaceId: crew.id, title, start: end - 2 * 3600e3, end, allDay: false });
  localStorage.setItem('wcw-data-v1', JSON.stringify(s));
}, [title, hoursAgo]);

(async () => {
  const b = await chromium.launch();
  const ctx = await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB' });
  await namesOnly(ctx);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(B + '/app');
  await p.waitForSelector('main .today-widget');
  ok(!(await p.getByTestId('kept-prompt').count()), 'no question while no shared plan has passed');

  await addPast(p, 'Pizza night', 20);
  await addPast(p, 'Climbing', 30);
  await addPast(p, 'Board games', 40);
  await p.reload();
  const card = p.getByTestId('kept-prompt');
  await card.waitFor();
  ok(await card.getByText('Did “Pizza night” happen?').isVisible(), 'asks about the newest passed plan');
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/kept-ask.png` });
  await card.getByRole('button', { name: 'It happened' }).click();
  ok(await card.getByText('Nice. Time together, kept.').isVisible(), 'yes lands with a kind line');
  ok(await card.getByText('1 plan kept so far.').isVisible(), 'and the kept count');
  const offer = card.getByRole('link', { name: 'Share a monthly budget too?' });
  ok(await offer.count() <= 1, 'a shared budget is offered at most once, after a kept plan (it left setup)');
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/kept-yes.png` });

  await p.reload();
  await card.waitFor();
  ok(await card.getByText('Did “Climbing” happen?').isVisible(), 'each plan is asked about once, then the next');
  await card.getByRole('button', { name: 'It didn’t' }).click();
  ok(await card.getByText('No worries, it happens.').isVisible(), 'no is met without guilt');
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/kept-no.png` });
  await card.getByRole('button', { name: 'Pick a new time' }).click();
  const title = p.getByRole('dialog').getByRole('textbox').first();
  await title.waitFor();
  ok((await title.inputValue()).includes('Climbing'), 'Pick a new time opens Add with the same title');
  await p.keyboard.press('Escape');

  // Roadmap C3: moved is its own answer, not a miss.
  await p.reload();
  await card.waitFor();
  ok(await card.getByText('Did “Board games” happen?').isVisible(), 'then the oldest one');
  await card.getByRole('button', { name: 'We moved it' }).click();
  ok(await card.getByText('Moved, not missed.').isVisible(), 'moved is answered as moved, not missed');
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/kept-moved.png` });

  await p.reload();
  await p.waitForSelector('main .today-widget');
  ok(!(await p.getByTestId('kept-prompt').count()), 'nothing left to ask');
  const stored = await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-kept')));
  ok(Object.values(stored).map((e) => e.a).sort().join() === 'kept,missed,moved', 'answers stay on this device');
  ok(!errors.length, 'no page errors ' + errors.join(' | '));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
