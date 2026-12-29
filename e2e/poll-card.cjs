// A decided poll shares as a little card (WCW-146): Share the result opens a sheet with
// the card drawn on the phone, Light/Dark and initials only change it, Share hands it on.
//   BASE_URL=http://localhost:3000 node e2e/poll-card.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const data = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1') || '{}'));

(async () => {
  const b = await chromium.launch();
  const ctx = await quiet(b, { ...devices['iPhone SE'], viewport: { width: 320, height: 640 } });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  // Record what goes to the share sheet instead of opening one.
  await p.addInitScript(() => {
    window.__shared = [];
    navigator.canShare = () => true;
    navigator.share = async (d) => { window.__shared.push({ text: d.text, name: d.files?.[0]?.name, type: d.files?.[0]?.type, size: d.files?.[0]?.size }); };
  });

  await p.goto(B + '/app');
  await p.click('text=Try it with demo data');
  await p.getByRole('link', { name: /Spaces/ }).first().waitFor();
  const st = await data(p);
  const crew = st.polls[0].spaceId;
  await p.goto(`${B}/app/space?id=${crew}&tab=polls`);
  const card = p.locator('.ic').filter({ hasText: 'Weekend dinner?' }).first();
  ok(!(await card.getByRole('button', { name: /^Share the result/ }).count()), 'an open poll has no result to share');

  await card.getByRole('button', { name: 'Close poll', exact: true }).click();
  // One of the five hasn't voted, so it asks first (WCW-248).
  await p.getByRole('alertdialog').getByRole('button', { name: 'Close poll' }).click();
  await card.getByRole('button', { name: /^Share the result/ }).click();
  const sheet = p.getByRole('dialog').filter({ has: p.getByRole('heading', { name: 'Share the result' }) });
  const img = sheet.locator('.poll-card-preview img');
  await img.waitFor({ timeout: 10000 });
  const alt = await img.getAttribute('alt');
  ok(/Weekend dinner\?/.test(alt), 'the preview is the card for this poll: ' + alt);
  ok(await card.locator('.poll-mini').getByText('It’s a plan').isVisible(), 'the poll shows its result as a mini card stamped as a plan');
  const size = () => img.evaluate((el) => new Promise((r) => (el.complete ? r([el.naturalWidth, el.naturalHeight]) : (el.onload = () => r([el.naturalWidth, el.naturalHeight])))));
  const [w, h] = await size();
  ok(w === 1080 && h >= 1080 && h <= 1350, `the card is square to 4:5 (${w}×${h})`);
  const pixel = () => img.evaluate((el) => { const c = document.createElement('canvas'); c.width = 4; c.height = 4; const x = c.getContext('2d'); x.drawImage(el, 0, 0, 4, 4); return Array.from(x.getImageData(0, 0, 1, 1).data.slice(0, 3)); });
  const light = await pixel();
  const before = await img.getAttribute('src');
  await sheet.getByRole('radio', { name: 'Dark' }).click();
  await p.waitForFunction((s) => document.querySelector('.poll-card-preview img')?.getAttribute('src') !== s, before);
  await p.waitForTimeout(200);
  const dark = await pixel();
  ok(dark[0] + dark[1] + dark[2] < light[0] + light[1] + light[2] - 200, `Dark redraws the card dark (${light} → ${dark})`);

  // Story size for Instagram and status.
  const before2 = await img.getAttribute('src');
  await sheet.getByRole('radio', { name: 'Story' }).click();
  await p.waitForFunction((s) => document.querySelector('.poll-card-preview img')?.getAttribute('src') !== s, before2);
  const [sw2, sh2] = await size();
  ok(sw2 === 1080 && sh2 === 1920, `Story makes a 9:16 card (${sw2}×${sh2})`);
  await sheet.getByRole('radio', { name: 'Chat or post' }).click();
  await p.waitForTimeout(600);

  const sw = await p.evaluate(() => document.documentElement.scrollWidth);
  ok(sw <= 320, `the sheet fits a 320 px phone (${sw})`);

  await sheet.getByRole('switch', { name: 'Show initials instead of names' }).click();
  await p.waitForTimeout(600);
  await sheet.getByRole('button', { name: 'Share', exact: true }).click();
  await p.waitForFunction(() => window.__shared.length > 0);
  const shared = (await p.evaluate(() => window.__shared))[0];
  ok(shared.type === 'image/png' && shared.size > 20000 && /^Weekend dinner.*\.png$/.test(shared.name), `Share hands over the PNG, named after it (${shared.name})`);
  ok(/^Decided: Weekend dinner\? .+\. wecanwhen\.app\/\?s=card$/.test(shared.text), 'with one line and a tagged link: ' + shared.text);
  await sheet.waitFor({ state: 'hidden' });
  ok(true, 'the sheet closes after sharing');

  // A decided poll that isn't a plan shares its result on its own.
  await p.evaluate((sp) => {
    const d = JSON.parse(localStorage.getItem('wcw-data-v1'));
    d.polls.push({ id: 'film', spaceId: sp, question: 'Film night?', createdAt: Date.now(), confirmedOptionId: 'b',
      options: [{ id: 'a', label: 'Arrival', votes: ['demo-sam'] }, { id: 'b', label: 'Paddington 2', votes: ['me', 'demo-noor'] }] });
    localStorage.setItem('wcw-data-v1', JSON.stringify(d));
  }, crew);
  await p.reload();
  const film = p.locator('.ic').filter({ hasText: 'Film night?' }).first();
  await film.getByRole('button', { name: /^Share the result/ }).click();
  await sheet.locator('.poll-card-preview img').waitFor({ timeout: 10000 });
  ok(/Paddington 2/.test(await sheet.locator('.poll-card-preview img').getAttribute('alt')), 'a plain decided poll gets its card too');

  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
