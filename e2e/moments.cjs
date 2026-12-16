// Small moments (WCW-100): each kind added from "Add something" lands with its own
// drawn mark: big above the toast, then flown into it (a plan keeps the confetti burst); a done to-do gets a seal
// at its tick box; reduced motion floats nothing. Stills go to SHOTS_DIR when set (for design review).
//   BASE_URL=http://localhost:3000 node e2e/moments.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SHOTS_DIR;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

const KINDS = [
  ['Task', 'task', async (s) => { await s.getByLabel('Task', { exact: true }).fill('Call the vet'); }],
  ['Shopping', 'shopping', async (s) => { await s.getByLabel('Items').fill('limes, bread'); }],
  ['Poll', 'poll', async (s) => { await s.getByLabel('Question').fill('Where should we eat?'); await s.getByLabel('Option 1').fill('Pizza'); await s.getByLabel('Option 2').fill('Ramen'); }],
  ['Expense', 'expense', async (s) => { await s.getByLabel('What for').fill('Groceries'); await s.getByLabel('Amount').fill('24'); }],
  ['Note', 'note', async (s) => { await s.getByLabel('Note', { exact: true }).fill('Door code 4512'); }],
  ['Plan', 'event', async (s) => { await s.getByLabel('What', { exact: true }).fill('Picnic'); }],
];

async function run(b, reduced) {
  const errors = [];
  const p = await (await quiet(b, { ...devices['iPhone 13'], reducedMotion: reduced ? 'reduce' : 'no-preference' })).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(B + '/app');
  await p.getByRole('button', { name: /demo data/i }).click();
  await p.waitForSelector('.nav');
  const sheet = () => p.getByRole('dialog').filter({ visible: true }).last();
  const tag = reduced ? '[reduced] ' : '';
  for (const [label, kind, fill] of KINDS) {
    await p.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Add' }).click();
    await p.getByRole('heading', { name: 'Add something' }).waitFor();
    await p.waitForTimeout(450);
    await sheet().getByText(label, { exact: true }).click();
    await p.waitForTimeout(450);
    await fill(sheet());
    await sheet().locator('button[type=submit]').click();
    if (kind === 'event') {
      if (reduced) { await p.waitForTimeout(150); ok(await p.locator('.burst').count() === 0, `${tag}${label}: no burst`); }
      else {
        await p.waitForSelector('.burst', { state: 'attached', timeout: 1500 });
        if (SHOTS) { await p.waitForTimeout(350); await p.screenshot({ path: `${SHOTS}/moment-${kind}.png` }); }
        ok(true, `${label}: the confetti burst`);
        await p.waitForSelector('.burst', { state: 'detached', timeout: 2500 });
      }
    } else {
      // Drawn in the toast that says what landed, never floating over another card.
      const mark = p.locator(`.astryx-toast .moment-mark.moment-${kind}`).first();
      await mark.waitFor({ state: 'attached', timeout: 1500 });
      if (reduced) ok(await p.locator('.moment').count() === 0, `${tag}${label}: nothing flies, the mark just sits in the toast`);
      else {
        // Big where the eye is, above the toast, then it flies into the toast and stays.
        const fly = p.locator(`.moment.is-flying.moment-${kind}`);
        await fly.waitFor({ state: 'attached', timeout: 1000 });
        // Both read in one frame, against the toast that holds this mark (an older toast may still be leaving).
        const { big, toast } = await p.evaluate((k) => {
          const svg = document.querySelector(`.moment.is-flying.moment-${k} svg`).getBoundingClientRect();
          const t = document.querySelector(`.moment-mark.moment-${k}`).closest('.astryx-toast').getBoundingClientRect();
          return { big: { width: svg.width, y: svg.top, height: svg.height }, toast: { y: t.top } };
        }, kind);
        ok(big.width >= 90 && big.y + big.height <= toast.y + 4, `${label}: plays big just above the toast (${Math.round(big.width)} px, mark bottom ${Math.round(big.y + big.height)}, toast top ${Math.round(toast.y)})`);
        if (SHOTS) { await p.waitForTimeout(450); await p.screenshot({ path: `${SHOTS}/fly-${kind}.png` }); }
        await fly.waitFor({ state: 'detached', timeout: 2500 });
        ok(await mark.evaluate((e) => getComputedStyle(e).visibility) === 'visible', `${label}: then lands in the toast and stays there`);
      }
    }
    await p.waitForTimeout(400);
  }
  // Finishing a to-do or chore: its own encouraging seal; the last one cleared gets the burst.
  const home = await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).spaces.find((s) => s.name === 'Home').id);
  await p.goto(`${B}/app/space?id=${home}&tab=tasks`);
  await p.getByRole('heading', { name: 'To-dos' }).waitFor().catch(() => {});
  const open = () => p.getByRole('tabpanel').getByRole('checkbox', { checked: false });
  await open().first().waitFor();
  const tickFirst = async () => { const c = open().first(); await c.evaluate((e) => e.scrollIntoView({ block: 'center' })); await c.check(); };
  await tickFirst();
  if (reduced) ok(await p.locator('.moment, .burst').count() === 0, `${tag}done: nothing floats`);
  else {
    await p.waitForSelector('.moment-done', { state: 'attached', timeout: 1500 });
    if (SHOTS) { await p.waitForTimeout(520); await p.screenshot({ path: `${SHOTS}/moment-done.png` }); }
    ok(true, 'a finished to-do gets its own seal (.moment-done)');
    await p.waitForSelector('.moment-done', { state: 'detached', timeout: 2500 });
    // Tick until nothing due is left: chores move to their next turn and stop counting.
    const dueTitles = () => p.evaluate((id) => { const t0 = new Date(); const today = `${t0.getFullYear()}-${String(t0.getMonth() + 1).padStart(2, '0')}-${String(t0.getDate()).padStart(2, '0')}`; return JSON.parse(localStorage.getItem('wcw-data-v1')).tasks.filter((t) => t.spaceId === id && !t.done && (!t.repeat || !t.due || t.due <= today)).map((t) => t.title); }, home);
    const due = async () => (await dueTitles()).length;
    const tickFirstDue = async () => { const [t] = await dueTitles(); const c = p.getByRole('checkbox', { name: `Done: ${t}`, exact: true }).first(); await c.evaluate((e) => e.scrollIntoView({ block: 'center' })); await c.check(); };
    let n = await due();
    ok(n > 0, `there is still something due (${n})`);
    while (n > 1) { await tickFirstDue(); await p.waitForTimeout(250); n = await due(); }
    await tickFirstDue();
    await p.waitForSelector('.burst', { state: 'attached', timeout: 1500 });
    ok(await p.getByText(/all caught up/).first().isVisible(), 'clearing the last thing due: the full burst and "You’re all caught up."');
    const toasts = await p.locator('.astryx-toast').allInnerTexts();
    ok(toasts.some((t) => /all caught up/.test(t)) && !toasts.some((t) => /Done:.*Done:/s.test(t)), `"done" is said once in that toast (${toasts.find((t) => /caught up/.test(t))?.replace(/\s+/g, ' ')})`);
  }
  if (!reduced) {
    // Nothing is left behind on the next screen.
    await p.goto(B + '/app/spaces');
    ok(await p.locator('.moment').count() === 0, 'no moment left over after navigating');
  }
  ok(errors.length === 0, `${tag}no page errors (${errors.join('; ')})`);
}

(async () => {
  const b = await chromium.launch();
  try { await run(b, false); await run(b, true); } finally { await b.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
