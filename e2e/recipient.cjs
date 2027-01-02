// P0-1 recipient moment (Plamen 2026-12-20, BIG_PICTURE_FLOWS_PROPOSAL §4): what a /t link shows
// before any script runs (and to link previews), the recipient's answer and result on phone and
// desktop, and the sender's status card keeping a running-out link going another week.
//   BASE_URL=http://localhost:3000 node e2e/recipient.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const fs = require('node:fs');
const path = require('node:path');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR || 'docs/screenshots';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

async function ctxOf(b, opts) {
  const ctx = await quiet(b, { ...opts, locale: 'en-GB', timezoneId: 'Europe/Prague' }, { early: true });
  // Copy and Send really reach the clipboard (the waiting card only starts once they do).
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  const counts = [];
  await ctx.route('**/rest/v1/rpc/count_together_step', (route) => { counts.push(route.request().postData() || ''); route.fulfill({ status: 204, body: '' }); });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  return { ctx, p, counts, errors };
}

/** A sender's link: evenings all week. */
async function makeLink(b) {
  // Copy only counts as sent once the clipboard write resolves (fix batch 2026-12-20 item 7), so allow it.
  const A = await ctxOf(b, { ...devices['iPhone 13'], permissions: ['clipboard-read', 'clipboard-write'] });
  await A.p.goto(B + '/t');
  await A.p.locator('form.ft-form').waitFor();
  await A.p.getByRole('button', { name: 'Evening every day' }).click();
  await A.p.getByLabel('Your name').fill('Alex');
  await A.p.getByRole('button', { name: /get my link/i }).click();
  await A.p.getByRole('heading', { name: /now send it to your person/i }).waitFor();
  return { A, link: await A.p.getByRole('textbox', { name: 'Link' }).inputValue() };
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch();

  // ---------- before the script: the prerendered page and its link preview ----------
  const html = fs.existsSync('out/t.html') ? fs.readFileSync('out/t.html', 'utf8') : await (await fetch(B + '/t')).text();
  ok(/Answer in 10 seconds/.test(html) && /No account, no app/.test(html) && /stores nothing about it/.test(html), 'P0-1: the page HTML itself says 10 seconds, no account, and the privacy line');
  const og = (prop) => (html.match(new RegExp(`<meta property="og:${prop}" content="([^"]*)"`)) || [])[1];
  ok(og('title') && /10 seconds/.test(og('description') || '') && /\/og\/together\.png$/.test(og('image') || ''), `P0-1: link preview tags: "${og('title')}" / "${og('description')}"`);
  ok(!/Alex/.test(html), 'no name in the page HTML (the week lives in the #fragment)');

  const { A, link } = await makeLink(b);
  const N = await ctxOf(b, { ...devices['iPhone 13'], javaScriptEnabled: false });
  await N.p.goto(link);
  ok(await N.p.getByText('Answer in 10 seconds').isVisible() && await N.p.getByText(/stores nothing about it/).isVisible(), 'P0-1: with no script at all, the link still says what it is and that no account is needed');
  await N.p.screenshot({ path: path.join(SHOTS, 'recipient-no-script-phone.png') });
  await N.ctx.close();

  // A messenger-style preview card drawn from the page's own OG tags (the container can't reach a
  // real messenger, so this shows exactly the title, text and image a messenger reads).
  const M = await ctxOf(b, { viewport: { width: 420, height: 520 }, deviceScaleFactor: 2 });
  const img = 'data:image/png;base64,' + fs.readFileSync('out/og/together.png').toString('base64');
  await M.p.setContent(`<html><body style="margin:0;background:#e5ddd5;font-family:-apple-system,Segoe UI,Roboto,sans-serif">
    <div style="margin:24px 16px;max-width:330px;margin-left:auto;background:#dcf8c6;border-radius:12px;padding:6px;box-shadow:0 1px 1px rgba(0,0,0,.15)">
      <div style="background:#fff;border-radius:8px;overflow:hidden">
        <img src="${img}" style="width:100%;display:block">
        <div style="padding:8px 10px"><div style="font-weight:600;font-size:14px;color:#111">${og('title')}</div>
        <div style="font-size:13px;color:#555;margin-top:2px">${og('description')}</div>
        <div style="font-size:12px;color:#888;margin-top:4px">wecanwhen.app</div></div>
      </div>
      <div style="padding:6px 4px 2px;font-size:14px;color:#111;word-break:break-all">When are we both free this week? Tap yours, it takes 10 seconds, no app: <span style="color:#027eb5">${link.replace(B, 'https://wecanwhen.app')}</span></div>
    </div></body></html>`);
  await M.p.screenshot({ path: path.join(SHOTS, 'recipient-messenger-preview.png') });
  await M.ctx.close();

  // ---------- recipient on phone and desktop ----------
  for (const [tag, opts] of [['phone', devices['iPhone 13']], ['desktop', { viewport: { width: 1280, height: 900 } }]]) {
    const G = await ctxOf(b, opts);
    await G.p.goto(link);
    await G.p.getByRole('heading', { level: 1, name: /Alex wants to know when you’re both free/ }).waitFor();
    ok(/No account, no app\./.test(await G.p.locator('.ft-lead').first().innerText()), `${tag}: sender framing, 10 seconds, no account`);
    await G.p.waitForTimeout(600);
    await G.p.screenshot({ path: path.join(SHOTS, `recipient-answer-${tag}.png`) });
    const t0 = Date.now();
    await G.p.getByRole('button', { name: 'Evenings' }).click();
    await G.p.getByLabel('Your name').fill('Sam');
    await G.p.getByRole('button', { name: /show our overlap/i }).click();
    await G.p.getByTestId('best-bet').waitFor();
    ok(Date.now() - t0 < 10_000, `${tag}: answered with chips in ${((Date.now() - t0) / 1000).toFixed(1)} s, no account`);
    ok(!G.counts.length || G.counts.some((c) => /answer_fast|answer_under_30s/.test(c)), `${tag}: time to answer counted as a bucket only (cloud builds)`);
    await G.p.waitForTimeout(900);
    await G.p.screenshot({ path: path.join(SHOTS, `recipient-result-${tag}.png`) });
    const [ics] = await Promise.all([G.p.waitForEvent('download'), G.p.getByRole('button', { name: 'Plan it: add to my calendar' }).click()]);
    ok(/\.ics$/.test(ics.suggestedFilename()) && (!G.counts.length || G.counts.some((c) => /result_planned/.test(c))), `${tag}: best bet to a calendar in one tap, counted`);
    ok(G.counts.every((c) => /^\{"p_step":"[a-z_0-9]+"\}$/.test(c)), `${tag}: counter bodies carry the step name only`);
    ok(!G.errors.length, `${tag}: no page errors ${G.errors.join(' | ')}`);
    await G.ctx.close();
  }

  // ---------- sender: status card, expiry, keep it going ----------
  await A.p.getByRole('button', { name: 'Copy', exact: true }).click();
  // Wait until the copy really landed and the link is remembered, before moving the clock (CI race, 2026-12-20).
  await A.p.waitForFunction(() => (JSON.parse(localStorage.getItem('wcw-together-sent') || '[]') || []).length > 0, null, { timeout: 10_000 });
  // Six days later: the link's last day, at noon there. Before 6:00 it is still the night of the day before, and this
  // suite was red whenever it ran between midnight and six (WCW-253).
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Europe/Prague' }).format(new Date()));
  await A.p.clock.setFixedTime(new Date(Date.now() + 6 * 86_400_000 + (12 - hour) * 3_600_000));
  await A.p.goto(B + '/t');
  const card = A.p.getByTestId('link-status');
  await card.waitFor();
  ok(/Works until tonight/.test(await card.innerText()), 'sender: the status card says the link runs out tonight');
  await A.p.waitForTimeout(600);
  await card.screenshot({ path: path.join(SHOTS, 'recipient-status-extend.png') });
  const before = await A.p.evaluate(() => JSON.parse(localStorage.getItem('wcw-together-sent'))[0].code);
  await card.getByRole('button', { name: 'Keep it going another week' }).click();
  await A.p.waitForTimeout(400);
  const sent = await A.p.evaluate(() => JSON.parse(localStorage.getItem('wcw-together-sent')));
  ok(sent[0].code !== before && (!A.counts.length || A.counts.some((c) => /link_extended/.test(c))), 'sender: a new link for another week, kept and counted');
  ok(/Works until /.test(await card.innerText()) && !/tonight/.test(await card.innerText()), 'sender: the card now follows the new link');
  ok(!A.errors.length, `sender: no page errors ${A.errors.join(' | ')}`);
  await A.ctx.close();
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
