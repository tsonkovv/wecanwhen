// Fix batch 2026-12-20, item 1: "Keep it in WeCanWhen" from a Free Together result must keep the
// overlap. Both people free three evenings and nothing else; each one keeps the result on their own
// phone and Find time must show the same three evenings, name the link's best bet, and never say
// "No 2 h overlap yet" or ask to fill in question marks. Sender and partner, in English and Czech.
// Dummy names only. Before the fix every evening after a busy day was cut out as "sleep after a
// night shift", because the unmarked days and nights were stored as one long busy stretch.
//   BASE_URL=http://localhost:3000 node e2e/keep-overlap.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const fs = require('node:fs');
const path = require('node:path');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR || 'docs/screenshots';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

const LANGS = [
  ['en', 'en-GB', {}],
  ['cs', 'cs-CZ', JSON.parse(fs.readFileSync(path.join(__dirname, '../src/lib/i18n/messages/cs.json'), 'utf8'))],
];
// Evenings of days 1, 3 and 6 of the link (always in the future, whatever time the test runs).
const EVENINGS = [1 * 4 + 2, 3 * 4 + 2, 6 * 4 + 2];

async function phone(b, locale) {
  const ctx = await quiet(b, { ...devices['iPhone 13'], locale, timezoneId: 'Europe/Prague' });
  // A cloud-configured build also counts steps on Supabase: answer here so tests never add to live numbers.
  await ctx.route('**/rest/v1/rpc/count_together_step', (route) => route.fulfill({ status: 204, body: '' }));
  await ctx.route('**/rest/v1/rpc/count_funnel_step', (route) => route.fulfill({ status: 204, body: '' }));
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  return { ctx, p, errors };
}

/** Find time after Keep it: three shared evenings, the best bet named, no "no overlap" and no question marks. */
async function checkFindTime(p, t, tag) {
  await p.waitForURL(/\/app\/find-time/);
  await p.getByRole('heading', { name: t('Find time') }).waitFor();
  const section = p.locator('section[aria-labelledby="conf-h"]');
  await section.waitFor();
  const windows = section.locator('input[type="checkbox"]');
  await p.waitForTimeout(1500); // let the kept-it burst settle before counting and shots
  ok(await windows.count() === 3, `${tag}: Everyone’s free shows the 3 evenings from the result (got ${await windows.count()})`);
  const empty = t('No {hours} h overlap yet').replace('{hours}', '2');
  ok(!(await p.getByText(empty).count()), `${tag}: no "${empty}"`);
  ok(!(await p.getByText(t('Fill in the question-mark squares above. Unknown never counts as free.')).count()), `${tag}: no question-mark hint (nothing is unknown)`);
  ok(!(await p.getByTestId('sleep-note').count()), `${tag}: no sleep-after-a-night-shift line`);

  const best = p.getByTestId("carried-best");
  ok(await best.count() === 1 && (await best.innerText()).includes(t('Best bet')), `${tag}: the link’s best bet is named`);
  const starts = ((await section.innerText()).match(/18[:.]00/g) || []).length;
  ok(starts === 3, `${tag}: each of the 3 windows starts at 18:00`);
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch();
  for (const [lang, locale, dict] of LANGS) {
    const t = (k) => dict[k] || k;
    const brand = (k) => t(k).replace('{brand}', 'WeCanWhen');

    // ---------- sender ----------
    const A = await phone(b, locale);
    await A.p.goto(B + '/t');
    await A.p.locator('form.ft-form').waitFor();
    const cells = A.p.locator('button.ft-cell');
    for (const i of EVENINGS) await cells.nth(i).click();
    await A.p.getByLabel(t('Your name')).fill('Ana');
    await A.p.getByRole('button', { name: t('Get my link') }).click();
    const linkBox = A.p.getByRole('textbox', { name: t('Link'), exact: true });
    await linkBox.waitFor();
    const link = await linkBox.inputValue();

    // ---------- partner answers the same three evenings ----------
    const P = await phone(b, locale);
    await P.p.goto(link);
    await P.p.getByRole('button', { name: t('Pick exact days instead') }).click();
    await P.p.getByLabel(t('Your name')).fill('Petr');
    const pc = P.p.locator('button.ft-cell');
    for (const i of EVENINGS) await pc.nth(i).click();
    await P.p.getByRole('button', { name: t('Show our overlap') }).click();
    await P.p.getByTestId('best-bet').waitFor();
    ok(await P.p.locator('span.ft-cell.is-shared').count() === 3, `${lang}: the result shows 3 shared evenings`);
    const back = await P.p.getByRole('textbox', { name: t('Link'), exact: true }).inputValue();

    // partner keeps it
    await P.p.getByRole('button', { name: brand('Keep it in {brand}') }).click();
    await checkFindTime(P.p, t, `${lang} partner`);
    await P.p.screenshot({ path: path.join(SHOTS, `keep-overlap-${lang}-partner.png`), fullPage: true });
    ok(P.errors.length === 0, `${lang} partner: no page errors`);

    // ---------- sender opens the result sent back and keeps it ----------
    await A.p.goto(back);
    await A.p.getByTestId('best-bet').waitFor();
    await A.p.getByRole('button', { name: brand('Keep it in {brand}') }).click();
    await checkFindTime(A.p, t, `${lang} sender`);
    await A.p.screenshot({ path: path.join(SHOTS, `keep-overlap-${lang}-sender.png`), fullPage: true });
    ok(A.errors.length === 0, `${lang} sender: no page errors`);
    await A.ctx.close();
    await P.ctx.close();
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
