// WCW-186 full funnel (brain T-080, Muse queue item 4): the new counters fire (FUNNEL_COUNT_ON, on
// since Plamen's yes 2026-12-20), carry only fixed-list values, and the privacy page explains them.
// If the switch is set back to false, the same suite checks that nothing new is sent.
// Needs a cloud-configured build (counters only run with Supabase settings), like e2e-cloud.
//   NEXT_PUBLIC_SUPABASE_URL=https://e2e-test.supabase.co NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_test \
//   npm run build:release && BASE_URL=... node e2e/funnel.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const ON = !/FUNNEL_COUNT_ON: boolean = false/.test(require('node:fs').readFileSync('src/lib/domain/funnelCount.ts', 'utf8'));
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const ALLOWED = new Set(['p_step', 'p_lang', 'p_device', 'p_channel', 'p_medium', 'p_campaign']);

async function ctxOf(b, opts) {
  const ctx = await quiet(b, { ...opts, locale: 'en-GB', timezoneId: 'Europe/Prague' }, { early: true });
  const steps = [];
  const segs = [];
  await ctx.route('**/rest/v1/rpc/count_together_step', (r) => { steps.push(JSON.parse(r.request().postData() || '{}').p_step); r.fulfill({ status: 204, body: '' }); });
  await ctx.route('**/rest/v1/rpc/count_funnel_segment', (r) => { segs.push(JSON.parse(r.request().postData() || '{}')); r.fulfill({ status: 204, body: '' }); });
  const p = await ctx.newPage();
  return { ctx, p, steps, segs };
}
const settle = (p) => p.waitForTimeout(800);

(async () => {
  const b = await chromium.launch();
  console.log(ON ? 'mode: FUNNEL_COUNT_ON' : 'mode: funnel counting off');

  // A phone visit from an Instagram ad with our campaign tag.
  const A = await ctxOf(b, devices['iPhone 13']);
  await A.p.goto(B + '/?utm_source=ig&utm_medium=paid_social&utm_campaign=founding300');
  await settle(A.p);
  ok(!/utm_/.test(A.p.url()), 'the link tags leave the address bar');
  if (ON) {
    ok(A.steps.filter((s) => s === 'visit').length === 1, 'a visit is counted once');
    const v = A.segs.find((s) => s.p_step === 'visit');
    ok(v && v.p_lang === 'en' && v.p_device === 'phone' && v.p_channel === 'instagram' && v.p_medium === 'paid' && v.p_campaign === 'founding300',
      `visit segment: ${JSON.stringify(v)}`);
  } else {
    ok(!A.steps.includes('visit') && A.segs.length === 0, 'no visit and no segment is sent while the switch is off');
  }
  // A second page in the same tab is not a new visit, and keeps the tags it arrived with.
  await A.p.goto(B + '/t');
  await A.p.locator('form.ft-form').waitFor();
  await A.p.getByRole('button', { name: 'Evening every day' }).click();
  await A.p.getByLabel('Your name').fill('Alex');
  await A.p.getByRole('button', { name: /get my link/i }).click();
  await A.p.getByRole('heading', { name: /now send it to your person/i }).waitFor();
  await settle(A.p);
  ok(A.steps.includes('link_made'), 'link_made is counted as before');
  const link = await A.p.getByRole('textbox', { name: 'Link' }).inputValue();
  if (ON) {
    ok(A.steps.filter((s) => s === 'visit').length === 1, 'a later page in the same tab is not another visit');
    const m = A.segs.find((s) => s.p_step === 'link_made');
    ok(m && m.p_channel === 'instagram' && m.p_campaign === 'founding300', `link_made segment keeps the tab's channel and campaign: ${JSON.stringify(m)}`);
  } else {
    ok(A.segs.length === 0, 'no segment for link_made while off');
  }

  // The partner opens the link on a computer, in Czech, with no tags: direct.
  const P = await ctxOf(b, { viewport: { width: 1280, height: 800 } });
  await P.p.addInitScript(() => { try { localStorage.setItem('wcw-site-lang', 'cs'); } catch {} });
  await P.p.goto(link);
  await settle(P.p);
  ok(P.steps.includes('link_opened'), 'link_opened is counted as before');
  if (ON) {
    const o = P.segs.find((s) => s.p_step === 'link_opened');
    ok(o && o.p_device === 'desktop' && o.p_channel === 'direct' && o.p_medium === 'none' && o.p_campaign === 'none', `link_opened segment: ${JSON.stringify(o)}`);
  }

  // WCW-252: the counters count what happened, not the tap, and leave out the app and the sender.
  const n = (X, step) => X.steps.filter((s) => s === step).length;
  const sheet = (X, closed) => X.p.evaluate((closed) => Object.defineProperty(navigator, 'share', { configurable: true, value: async () => { if (closed) throw new DOMException('closed', 'AbortError'); } }), closed);
  ok(n(P, 'visit') === 0, 'a link with somebody’s times is an opened link, not a visit');
  await P.p.reload();
  await settle(P.p);
  ok(n(P, 'link_opened') === 1, 'opened once in this tab, also after a reload');
  await P.p.getByRole('button', { name: /^Evenings/ }).click();
  await P.p.getByLabel('Your name').fill('Petr');
  await P.p.getByRole('button', { name: 'Show our overlap' }).click();
  await P.p.getByTestId('best-bet').waitFor();
  await sheet(P, true);
  await P.p.getByRole('button', { name: 'Send it back' }).click();
  await settle(P.p);
  ok(n(P, 'answered') === 1 && n(P, 'result_shared') === 0, 'answered; the share sheet was closed, so nothing went back');
  await sheet(P, false);
  await P.p.getByRole('button', { name: 'Send it back' }).click();
  await settle(P.p);
  ok(n(P, 'result_shared') === 1, 'it went back: counted');
  const answered = await P.p.getByRole('textbox', { name: 'Link' }).inputValue();

  await sheet(A, true);
  await A.p.getByRole('button', { name: 'Send the link' }).click();
  await settle(A.p);
  ok(n(A, 'link_sent') === 0 && await A.p.evaluate(() => localStorage.getItem('wcw-together-sent')) === null, 'the share sheet was closed: no link was sent');
  await sheet(A, false);
  await A.p.getByRole('button', { name: 'Send the link' }).click();
  await settle(A.p);
  ok(n(A, 'link_sent') === 1, 'the share sheet took it: sent');
  // Somebody next to Alex answers on the same phone: a real answer. Alex under another name isn't one.
  await A.p.goto('about:blank');
  await A.p.goto(answered);
  await A.p.getByRole('button', { name: 'Add someone else on this phone' }).click();
  await A.p.getByRole('button', { name: /^Evenings/ }).click();
  await A.p.getByLabel('Your name').fill('Robin');
  await A.p.getByRole('button', { name: 'Show our overlap' }).click();
  await A.p.getByTestId('best-bet').waitFor();
  await settle(A.p);
  ok(n(A, 'answered') === 1 && n(A, 'overlap_shown') === 0, 'somebody added on the sender’s phone is counted; the overlap on this page is not Today’s');
  // WCW-263: how many people a link gets, and whether somebody who answered makes one of their own.
  ok(n(A, 'three_in') === 1 && n(A, 'four_in') === 0, 'Alex, Petr and Robin: three people in one link');
  const G = await ctxOf(b, devices['iPhone 13']);
  await G.p.goto(link);
  await G.p.getByRole('button', { name: /^Evenings/ }).click();
  await G.p.getByLabel('Your name').fill('Joe');
  await G.p.getByRole('button', { name: 'Show our overlap' }).click();
  await G.p.getByTestId('best-bet').waitFor();
  ok(n(G, 'three_in') === 0, 'Joe’s answer to the first link is two people');
  const joe = await G.p.getByRole('textbox', { name: 'Link' }).inputValue();
  await A.p.goto('about:blank');
  await A.p.goto(joe);
  await A.p.getByRole('button', { name: 'Put the answers together' }).click();
  await A.p.getByRole('button', { name: 'Send it to everyone' }).waitFor();
  await settle(A.p);
  ok(n(A, 'four_in') === 1, 'put together with Joe’s: four people, so three answers to one link');
  await P.p.goto('about:blank');
  await P.p.goto(joe);
  await P.p.getByTestId('filled-in').waitFor();
  await P.p.getByRole('button', { name: 'Show our overlap' }).click();
  await P.p.getByTestId('best-bet').waitFor();
  await settle(P.p);
  ok(n(P, 'answered') === 1 && n(P, 'link_opened') === 1 && n(P, 'three_in') === 1, 'Petr opens Joe’s answer too: the third person in it, but neither another opened link nor another answer');
  await sheet(P, false);
  await P.p.getByRole('button', { name: 'Send it back' }).click();
  await P.p.getByRole('button', { name: 'Make my own link' }).click();
  ok(n(P, 'own_link') === 0, 'a link of one’s own counts once it is made');
  await P.p.getByRole('button', { name: 'Get my link' }).click();
  await P.p.getByRole('button', { name: 'Send the link' }).waitFor();
  await settle(P.p);
  ok(n(P, 'own_link') === 1 && n(P, 'link_made') === 1 && n(A, 'own_link') === 0, 'Petr’s own link after answering Alex’s');

  const O = await ctxOf(b, devices['iPhone 13']);
  await O.p.goto(B + '/app');
  await settle(O.p);
  ok(n(O, 'visit') === 0, 'a start of the app is not a visit');
  await O.p.goto(B + '/t');
  await O.p.locator('button.ft-cell').nth(6).click();
  await O.p.getByLabel('Your name').fill('Kim');
  await O.p.getByRole('button', { name: 'Get my link' }).click();
  await O.p.getByRole('button', { name: 'Send the link' }).waitFor();
  await sheet(O, false);
  await O.p.getByRole('button', { name: 'Send the link' }).click();
  const own = await O.p.getByRole('textbox', { name: 'Link' }).inputValue();
  await O.p.evaluate(() => localStorage.setItem('wcw-together-name', 'Kimberly'));
  await O.p.goto('about:blank');
  await O.p.goto(own);
  await O.p.getByRole('button', { name: /^Evenings/ }).click();
  await O.p.getByRole('button', { name: 'Show our overlap' }).click();
  await O.p.getByTestId('best-bet').waitFor();
  await settle(O.p);
  ok(n(O, 'link_opened') === 0 && !O.steps.some((s) => /^answer/.test(s)), 'the sender under another name neither opened nor answered it');

  // Every request carries only the six known fields, never the link, a name or a size.
  for (const s of [...A.segs, ...P.segs, ...G.segs]) ok(Object.keys(s).every((k) => ALLOWED.has(k)) && !JSON.stringify(s).includes('Alex'), `only fixed fields in ${s.p_step}`);

  // WCW-195 homepage demo A/B: the arm's visit, the demo's start and reveal, the tap on the
  // button and the link made on /t are counted for that arm (Math.random pinned to the demo arm).
  const D = await ctxOf(b, devices['iPhone 13']);
  await D.p.addInitScript(() => { Math.random = () => 0.1; });
  await D.p.goto(B + '/?lang=en');
  await settle(D.p);
  const demo = D.p.locator('#demo');
  await demo.getByRole('button', { name: 'Thursday' }).click();
  await demo.locator('button.lp-demo-cta').click();
  await demo.locator('a.lp-demo-cta').click();
  await D.p.locator('form.ft-form').waitFor();
  await D.p.getByRole('button', { name: 'Evening every day' }).click();
  await D.p.getByLabel('Your name').fill('Sam');
  await D.p.getByRole('button', { name: /get my link/i }).click();
  await D.p.getByRole('heading', { name: /now send it to your person/i }).waitFor();
  await settle(D.p);
  const want = ['demo_seen', 'demo_start', 'demo_complete', 'cta_demo', 'link_made_demo'];
  if (ON) ok(want.every((s) => D.steps.includes(s)) && !D.steps.some((s) => /control/.test(s)), `demo arm counted end to end: ${D.steps.filter((s) => want.includes(s)).join(', ')}`);
  else ok(!D.steps.some((s) => want.includes(s)), 'no demo steps while the switch is off');
  // A forced arm (previews, audits) is never counted.
  const F = await ctxOf(b, devices['iPhone 13']);
  await F.p.goto(B + '/?lp=demo&lang=en');
  await settle(F.p);
  await F.p.locator('#demo').getByRole('button', { name: 'Thursday' }).click();
  await F.p.locator('#demo button.lp-demo-cta').click();
  await settle(F.p);
  ok(!F.steps.some((s) => /demo|control/.test(s)), 'a forced ?lp= load counts nothing');

  // The privacy page follows the same switch.
  await A.p.goto(B + '/privacy');
  const has = await A.p.getByText(/split by the app’s language, the kind of device/).count();
  ok(ON ? has === 1 : has === 0, ON ? 'the privacy page explains the new counting' : 'the privacy page is unchanged while off');

  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
