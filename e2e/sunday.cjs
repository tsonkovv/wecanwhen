// Sunday minute (WCW-160): opt-in weekly check on Today. Offered on a Sunday only, a no is final,
// a yes asks for one plan for the week from the best shared time, and it steps aside once one exists.
//   BASE_URL=http://localhost:3000 node e2e/sunday.cjs
const { chromium, devices } = require('playwright');
const { quiet, WIDEST } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

// The next Sunday at 10:00 local time (today if it is Sunday), but not in the first week of a month: there last month's recap goes first.
const sunday = () => { const d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7)); if (d.getDate() <= 7) d.setDate(d.getDate() + 7); d.setHours(10, 0, 0, 0); return d; };
const monday = () => { const d = sunday(); d.setDate(d.getDate() + 1); return d; };

async function fresh(b, when) {
  const ctx = await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB' });
  const p = await ctx.newPage();
  await p.clock.setFixedTime(when);
  await p.goto(B + '/app');
  await p.getByRole('button', { name: /demo data/i }).click();
  await p.waitForSelector('main .today-widget');
  return { ctx, p };
}

/** The smallest phone with the largest text: every word of a step's buttons stands inside its button, and the button on the card. */
async function narrow(b, lang) {
  const ctx = await quiet(b, { ...devices['iPhone 13'], viewport: { width: 320, height: 640 }, locale: 'en-GB' });
  const p = await ctx.newPage(), card = p.getByTestId('sunday-minute');
  await p.clock.setFixedTime(sunday());
  await p.goto(B + '/app');
  await p.getByRole('button', { name: /demo data/i }).click();
  await p.waitForSelector('main .today-widget');
  await p.evaluate((l) => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1')), t = new Date(); t.setDate(t.getDate() - 10); t.setHours(19, 0, 0, 0);
    s.events = [{ id: 'first', spaceId: s.spaces.find((x) => x.members.length > 1 && x.kind !== 'personal').id, title: 'Dinner', start: +t, end: +t + 7200e3, allDay: false }];
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
    localStorage.setItem('wcw-prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('wcw-prefs') || '{}'), language: l, textSize: 'xl' }));
  }, lang);
  await p.reload();
  await card.waitFor();
  for (const step of ['offer', 'back', 'pick']) {
    await p.waitForTimeout(700);
    if (SHOTS) { await card.evaluate((n) => n.scrollIntoView({ block: 'center' })); await p.screenshot({ path: `${SHOTS}/sunday-320-large-${lang}-${step}.png` }); }
    const out = await card.evaluate((box) => [...box.querySelectorAll('.astryx-button')].filter((el) => el.innerText.trim()).flatMap((el) => {
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), r = el.getBoundingClientRect(), bad = r.right > box.getBoundingClientRect().right - 12 ? ['the button'] : [];
      for (let n = walk.nextNode(); n; n = walk.nextNode()) { const at = document.createRange(); at.selectNodeContents(n); if ([...at.getClientRects()].some((q) => q.left < r.left + 4 || q.right > r.right - 4)) bad.push(n.data); }
      return bad;
    }));
    ok(!out.length, `${lang}: the buttons of "${step}" fit 320 px with the largest text ${out.join(' | ')}`);
    await card.locator('.astryx-button').first().click();
  }
  await ctx.close();
}

(async () => {
  const wide = await chromium.launch(WIDEST);
  await Promise.all(['cs', 'pl', 'uk', 'bg'].map((l) => narrow(wide, l)));
  await wide.close();
  const b = await chromium.launch();
  const errors = [];

  const mon = await fresh(b, monday());
  ok(!(await mon.p.getByTestId('sunday-minute').count()), 'nothing on a weekday');
  await mon.ctx.close();

  const { ctx, p } = await fresh(b, sunday());
  p.on('pageerror', (e) => errors.push(e.message));
  // Demo plans fall in the coming week; clear them so the minute has something to ask.
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('wcw-data-v1')); s.events = []; localStorage.setItem('wcw-data-v1', JSON.stringify(s)); });
  await p.reload();
  const card = p.getByTestId('sunday-minute');
  await p.waitForSelector('main .today-widget');
  await p.waitForTimeout(500);
  ok(await card.count() === 0, 'before a first plan together there is no habit to offer (WCW-252)');
  // One dinner ten days ago: since then there is.
  await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
    const t = new Date(); t.setDate(t.getDate() - 10); t.setHours(19, 0, 0, 0);
    s.events.push({ id: 'first', spaceId: s.spaces.find((x) => x.members.length > 1 && x.kind !== 'personal').id, title: 'Dinner', start: +t, end: +t + 7200e3, allDay: false });
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
  });
  await p.reload();
  await card.waitFor();
  ok(await card.getByText('A Sunday minute?').isVisible(), 'offered on a Sunday, opt-in');
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/sunday-offer.png` });
  const high = await card.getByRole('button').evaluateAll((all) => all.filter((x) => /^(Yes, every Sunday|No thanks|Next)$/.test(x.textContent.trim())).map((x) => Math.round(x.getBoundingClientRect().height)));
  ok(high.length >= 2 && high.every((h) => h === 48), `buttons whose words may wrap are as high as the others: ${high.join(', ')}`);
  await card.getByRole('button', { name: 'Yes, every Sunday' }).click();
  await card.getByText('Your Sunday minute').waitFor();
  ok(await card.getByText('Step 1 of 3').isVisible() && await card.getByText(/A quiet week|plans? kept/).isVisible(), 'guided: step 1 looks back at the week, no guilt');
  if (SHOTS) { await p.waitForTimeout(1600); await card.evaluate((n) => n.scrollIntoView({ block: 'center' })); await p.screenshot({ path: `${SHOTS}/sunday-back.png` }); }
  await card.getByRole('button', { name: 'Next', exact: true }).click();
  await card.getByText('Step 2 of 3').waitFor();
  ok(await card.getByRole('button', { name: 'Ask with a poll' }).isVisible(), 'step 2 asks for one plan for the week');
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/sunday-pick.png` });
  const plan = card.getByRole('button', { name: 'Plan it' });
  ok(await plan.count() === 1 || await card.getByRole('link', { name: 'Find time' }).count() === 1, 'offers the best shared time, or Find time');

  // A plan for the week ends the ask.
  await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
    const sp = s.spaces.find((x) => x.members.length > 1 && x.kind !== 'personal');
    const t = new Date(); t.setDate(t.getDate() + 2); t.setHours(19, 0, 0, 0);
    s.events.push({ id: 'wk', spaceId: sp.id, title: 'Dinner out', start: +t, end: +t + 7200e3, allDay: false });
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
  });
  await p.reload();
  await card.getByText('This week has a plan').waitFor();
  ok(await card.getByText('Step 3 of 3').isVisible(), 'step 3: done once the week has a plan');
  ok(await card.getByText(/Dinner out/).isVisible(), 'names the plan the week already has');
  await card.getByRole('button', { name: 'Done for this Sunday' }).click();
  await card.waitFor({ state: 'detached', timeout: 3000 }); // it folds away (WCW-219)
  ok(!(await card.count()), 'X puts it away for this Sunday');
  await p.reload();
  await p.waitForSelector('main .today-widget');
  ok(!(await card.count()), 'and it stays away today');

  // Pause this week (roadmap C2): the streak waits, nothing breaks. With "Today together" on (WCW-261) this week's score is as good as done on a Sunday: it is the next one that is paused.
  await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1')); s.events = []; localStorage.setItem('wcw-data-v1', JSON.stringify(s));
    const v = JSON.parse(localStorage.getItem('wcw-prefs')); delete v.sundayDone; localStorage.setItem('wcw-prefs', JSON.stringify(v));
  });
  await p.reload();
  await card.waitFor();
  await card.getByRole('button', { name: /^Pause (this|next) week$/ }).click();
  ok(await card.getByText(/^(Paused for this week|Next week is paused)/).isVisible(), 'Pause the week: the streak waits');
  ok((await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-streak-pause') || '[]'))).length === 1, 'the paused week is kept on the device');

  await p.goto(B + '/app/settings');
  const sw = p.getByRole('switch', { name: /Sunday minute/ });
  ok(await sw.isChecked(), 'Settings shows it on');
  await sw.click();
  ok(!(await sw.isChecked()), 'and can switch it off');
  ok(!errors.length, 'no page errors ' + errors.join(' | '));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
