// Form sheets swipe away like native iOS sheets (WCW-067): an untouched form
// follows the finger and closes on a pull down; a pull that turns back stays
// open; once something is typed the swipe is guarded so the entry isn't lost.
//   BASE_URL=http://localhost:3000 node e2e/sheets.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

(async () => {
  const b = await chromium.launch();
  const ctx = await quiet(b, { ...devices['iPhone 13'] });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const cdp = await ctx.newCDPSession(p);
  // Touch events carry their own 12 ms timestamps (a real finger's pace), so the
  // sheet's release velocity is judged as on a phone, not by CDP's round trips.
  let t0 = 0, n = 0;
  const touch = (type, x, y) => {
    if (type === 'touchStart') { t0 = Date.now() / 1000; n = 0; }
    return cdp.send('Input.dispatchTouchEvent', { type, timestamp: t0 + n++ * 0.012, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  };
  // A finger drag through each y in `path`, 8 samples per leg, then lift.
  const drag = async (x, path) => {
    await touch('touchStart', x, path[0]);
    for (let i = 1; i < path.length; i++) {
      const [from, to] = [path[i - 1], path[i]];
      for (let k = 1; k <= 8; k++) await touch('touchMove', x, from + ((to - from) * k) / 8);
    }
    await touch('touchEnd');
    await p.waitForTimeout(700);
  };
  const pollHeading = p.getByRole('heading', { name: 'New poll' });
  const chooser = p.getByRole('heading', { name: 'Add something' });
  const openPoll = async () => {
    if (!(await chooser.isVisible())) { await p.getByRole('button', { name: /^Add/ }).first().click(); await chooser.waitFor(); await p.waitForTimeout(500); }
    await p.getByRole('dialog').filter({ has: chooser }).getByText('Poll', { exact: true }).click();
    await pollHeading.waitFor();
    await p.waitForTimeout(600);
  };
  const headY = async () => (await pollHeading.boundingBox()).y;
  // Wait until a sheet has come to rest (its top stops moving) before a finger lands on it.
  const settled = async (loc) => {
    let last = -1;
    for (let i = 0; i < 40; i++) {
      const y = (await loc.boundingBox())?.y ?? -1;
      if (y >= 0 && Math.abs(y - last) < 0.5) return y;
      last = y;
      await p.waitForTimeout(80);
    }
    return last;
  };

  await p.goto(B + '/app');
  await p.click('text=Try it with demo data');
  await p.goto(B + '/app/calendar');
  await p.getByRole('heading', { name: 'Calendar' }).waitFor();

  await openPoll();
  const y = await headY();
  await drag(200, [y, y + 160, y + 20]);
  ok(await pollHeading.isVisible(), 'a pull that turns back cancels and the sheet stays open');
  ok(Math.abs((await headY()) - y) < 2, 'it settles back exactly where it was');

  await drag(200, [y, y + 120]);
  await pollHeading.waitFor({ state: 'hidden', timeout: 2000 });
  ok(true, 'a short flick down dismisses an untouched form');
  ok(await chooser.isVisible(), 'a form picked from Add something pops back to it, like a pushed iOS sheet');

  await openPoll();
  await drag(200, [y, y + 400, y + 410]);
  await pollHeading.waitFor({ state: 'hidden', timeout: 2000 });
  ok(true, 'a long pull that eases off past the line dismisses it too');

  await openPoll();
  await p.getByRole('textbox').first().fill('Where to?');
  await drag(200, [y, y + 260]);
  ok(await pollHeading.isVisible(), 'after typing, a swipe no longer throws the entry away');
  await p.getByRole('button', { name: 'Back to all choices' }).click();
  await pollHeading.waitFor({ state: 'hidden' });
  ok(await chooser.isVisible(), 'Back slides the form away and shows the choices again');
  // The words wait behind the choices (WCW-268), so a swipe is held back there too, and again in the form.
  const by = await settled(chooser);
  await drag(200, [by, by + 260]);
  ok(await chooser.isVisible(), 'after Back a swipe on the choices doesn’t throw the entry away either');
  await openPoll();
  ok((await p.getByRole('textbox').first().inputValue()) === 'Where to?', 'the same choice again shows what was typed');
  await drag(200, [y, y + 260]);
  ok(await pollHeading.isVisible(), 'and is still not swiped away');
  await p.getByRole('button', { name: 'Back to all choices' }).click();
  await pollHeading.waitFor({ state: 'hidden' });
  await settled(chooser);
  await p.getByRole('dialog').filter({ has: chooser }).getByRole('button', { name: 'Close' }).click();
  await chooser.waitFor({ state: 'hidden' });
  ok(true, 'the choices have an X then, like every sheet a swipe doesn’t close');
  await openPoll();
  ok((await p.getByRole('textbox').first().inputValue()) === '', 'closed and opened again, the form starts empty');
  await drag(200, [y, y + 260]);
  await pollHeading.waitFor({ state: 'hidden', timeout: 2000 });
  ok(true, 'and swipes away again until something is typed');
  // The chooser is still sliding back in after the form left: start the flick where it rests.
  const cy = await settled(chooser);
  await drag(200, [cy, cy + 120]);
  await chooser.waitFor({ state: 'hidden', timeout: 2000 });
  ok(true, 'a second flick closes Add something too');

  ok(errors.length === 0, `no page errors (${errors.join('; ')})`);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
