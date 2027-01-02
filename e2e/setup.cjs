// Your setup on the You screen (WCW-116, brain T-056): progress for picture,
// invite and Home Screen; a step done since the last visit ticks itself off with
// the green "done" moment and a toast that names it; the last one gets the burst
// and the card leaves for good. Reduced motion: no drawing, same words.
//   BASE_URL=http://localhost:3000 node e2e/setup.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

const edit = (p, f) => p.evaluate((src) => {
  const d = JSON.parse(localStorage.getItem('wcw-data-v1'));
  new Function('d', src)(d);
  localStorage.setItem('wcw-data-v1', JSON.stringify(d));
}, f);

async function run(b, reduced) {
  const tag = reduced ? '[reduced] ' : '';
  const errors = [];
  const p = await (await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB', reducedMotion: reduced ? 'reduce' : 'no-preference' })).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(B + '/app');
  await p.getByRole('button', { name: /demo data/i }).click();
  await p.waitForSelector('.nav');
  await p.goto(B + '/app/you');
  const card = p.getByTestId('your-setup');
  await card.waitFor();
  ok(/1 of 3 done/.test(await card.innerText()), `${tag}the card counts what is done (demo spaces already have people)`);
  ok(await card.getByRole('link', { name: /Choose your picture/ }).getAttribute('href') === '/app/settings?show=picture', `${tag}an open step links to where it is done`);
  ok(await p.locator('.moment').count() === 0, `${tag}nothing plays on the first look`);
  ok(await p.getByRole('link', { name: 'Invite someone to a space' }).count() === 0 && await p.getByRole('link', { name: 'Install on your phone' }).count() === 1, `${tag}while the card shows, its steps are not repeated in the rows below`);

  // From the card to the picture and back, the way a person does it: the card is still in view.
  await card.getByRole('link', { name: /Choose your picture/ }).tap();
  await p.waitForURL('**/app/settings?show=picture');
  await p.getByRole('radio', { name: 'Bear' }).click();
  await p.waitForFunction(() => JSON.parse(localStorage.getItem('wcw-data-v1')).profile.avatar === 'bear');
  await p.locator('main').getByRole('link', { name: 'Settings' }).first().tap();
  await p.waitForURL('**/app/you');
  await card.waitFor();
  if (reduced) { await p.waitForTimeout(500); ok(await p.locator('.moment').count() === 0, `${tag}no drawn moment`); }
  else { await p.waitForSelector('.moment', { state: 'attached', timeout: 2000 }); ok(true, 'a step done since the last visit gets the green done moment at its row'); }
  await p.getByText('Your picture is in').last().waitFor();
  ok(true, `${tag}and a toast names the step`);

  // Home Screen can't be faked here; take it out of the list and finish with the invite already done.
  await p.evaluate(() => localStorage.setItem('wcw-setup', JSON.stringify({ seen: ['picture'], finished: false })));
  await p.addInitScript(() => { const m = window.matchMedia.bind(window); window.matchMedia = (q) => (q === '(display-mode: standalone)' ? { matches: true, media: q, addEventListener() {}, removeEventListener() {} } : m(q)); });
  await p.goto(B + '/app/you');
  await card.waitFor();
  if (!reduced) {
    const burst = await p.waitForSelector('.burst', { state: 'attached', timeout: 2500 });
    const at = await burst.evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).f / innerHeight);
    ok(at > 0 && at < 1, `the last step gets the full burst, on the screen also when the card is further down (${at.toFixed(2)})`);
  }
  await p.getByText('Your setup is done').last().waitFor();
  ok(true, `${tag}and says the setup is done`);
  await p.goto(B + '/app/you');
  await p.getByRole('heading', { name: 'Settings' }).waitFor();
  ok(await card.count() === 0, `${tag}the finished card is gone on the next visit`);
  ok(await p.getByRole('link', { name: 'Invite someone to a space' }).count() === 1, `${tag}and the Invite row is back in its group`);
  ok(errors.length === 0, `${tag}no page errors ${errors.join('; ')}`);
}

(async () => {
  const b = await chromium.launch();
  try { await run(b, false); await run(b, true); } finally { await b.close(); }
})().catch((e) => { console.error(e.message); process.exit(1); });
