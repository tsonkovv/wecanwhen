// Plan intent + trust at checkout (WCW-184, Muse P0-2). A visitor taps the founding
// lifetime ticket (and Pro yearly) on the landing, the sign-up card echoes the plan
// and price, setup runs, and the Pro page opens with the same plan, price and
// currency and the "Before you pay" terms quoted from /terms. The test stops before
// payment: the pay button is never pressed. Supabase is intercepted with fictional
// data; no real project, account, card or payment is used. Build as e2e/billing.cjs.
// SHOTS=<dir> saves phone + desktop screenshots in English and Czech.
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3100';
const SB = 'https://e2e-test.supabase.co';
const SHOTS = process.env.SHOTS || '';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const U = '00000000-0000-4000-8000-000000000001';
const PERSONAL = '00000000-0000-4000-8000-0000000000c1';
const HOME = '00000000-0000-4000-8000-0000000000c2';

const COPY = {
  en: {
    path: '/', locale: 'en-IE', ticket: 'Get founding lifetime', gateHead: 'Create your free account', yourPlan: 'Your plan',
    lifetime: /Founding lifetime · €99 once/, gateLine: 'First your free account, no card yet.', name: 'First name', email: 'Email',
    create: 'Create account', skip: 'Skip, I’ll send a free-time link instead', who: 'Who is it for?', couple: 'Couple', partner: 'Your partner',
    before: 'Before you pay', pay: /Continue to payment · €99/, quote: 'If you ask within 14 days of buying and haven’t used the Pro features yet, we refund it in full.',
    who2: 'You pay. Everyone in', currency: 'Euro (EUR)', yearly: 'Get Pro yearly', annualHead: /Pro yearly, founding price · €39\.99 \/ year/,
    renew: 'Monthly and yearly Pro renew automatically at the end of each period until you cancel.',
  },
  cs: {
    path: '/cs', locale: 'cs-CZ', ticket: 'Získat zakladatelské Pro navždy', gateHead: 'Založ si účet zdarma', yourPlan: 'Tvůj tarif',
    lifetime: /Zakladatelské Pro navždy · 1\s990\sKč/, gateLine: 'Nejdřív bezplatný účet, zatím bez karty.', name: 'Křestní jméno', email: 'E-mail',
    create: 'Založit účet', skip: 'Přeskočit, radši pošlu odkaz na volný čas', who: 'Pro koho je?', couple: 'Pár', partner: null,
    before: 'Než zaplatíš', pay: /1\s990\sKč/, quote: 'Když o to požádáš do 14 dnů od nákupu a funkce Pro jsi ještě nepoužil(a), vrátíme ti celou částku.',
    who2: 'Platíš ty.', currency: 'Česká koruna (CZK)', yearly: 'Získat Pro ročně', annualHead: /Pro ročně, zakladatelská cena · 799 Kč/,
    renew: 'Měsíční a roční Pro se na konci každého období automaticky obnovuje, dokud ho nezrušíš.',
  },
};

async function context(b, lang, form) {
  const dev = form === 'phone' ? { ...devices['iPhone 13'] } : { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 };
  const ctx = await quiet(b, { ...dev, locale: COPY[lang].locale, colorScheme: process.env.DARK ? 'dark' : 'light', reducedMotion: process.env.DARK ? 'reduce' : 'no-preference' });
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const user = { id: U, aud: 'authenticated', role: 'authenticated', email: 'pat@example.com', app_metadata: {}, user_metadata: { display_name: 'Pat' }, created_at: '2026-12-20T08:00:00Z' };
  const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: U, role: 'authenticated', exp, email: user.email })}.sig`;
  const st = { created: null, checkout: 0, counts: [] };
  const cors = { 'access-control-allow-origin': '*' };
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
  const spaceName = () => st.created?.p_name ?? 'Home';
  await ctx.route(`${SB}/**`, async (route) => {
    const r = route.request();
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    const u = new URL(r.url());
    const path = u.pathname;
    if (path === '/auth/v1/otp') return json(route, {});
    if (path === '/auth/v1/verify') return json(route, { access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r1', user });
    if (path === '/auth/v1/user') return json(route, user);
    if (path.startsWith('/auth/v1/')) return json(route, {}, 404);
    if (path === '/functions/v1/billing-checkout') { st.checkout++; return json(route, {}, 500); }
    if (path === '/rest/v1/rpc/create_space') { st.created = JSON.parse(r.postData()); return json(route, HOME); }
    if (path === '/rest/v1/rpc/billing_founding_status') return json(route, { ends: '2027-03-31', annual_sold: 0, annual_cap: 1000, annual_open: true, lifetime_sold: 0, lifetime_cap: 300, lifetime_open: true, lifetime_early_cap: 100 });
    if (path === '/rest/v1/rpc/space_billing_status') {
      const id = JSON.parse(r.postData()).p_space;
      return json(route, { space_id: id, pro: false, member_cap: 4, seats_used: 1, is_sponsor: false, line: null, subscription: null });
    }
    if (path === '/rest/v1/rpc/count_together_step') { st.counts.push(JSON.parse(r.postData()).p_step); return json(route, null); }
    if (path.startsWith('/rest/v1/rpc/')) return json(route, null);
    if (path.startsWith('/rest/v1/')) {
      const table = path.split('/').pop();
      if (r.method() !== 'GET') return json(route, []);
      if (table === 'space_members' && u.searchParams.get('select')?.includes('spaces!inner')) {
        return json(route, st.created ? [{ role: 'owner', spaces: { id: HOME, name: spaceName(), kind: st.created.p_kind, archived_at: null } }] : []);
      }
      const rows = {
        profiles: { id: U, display_name: 'Pat', currency: 'EUR' },
        spaces: [
          { id: PERSONAL, name: 'Personal', kind: 'personal', owner_id: U, created_at: '2026-12-20T08:00:00Z' },
          ...(st.created ? [{ id: HOME, name: spaceName(), kind: st.created.p_kind, owner_id: U, created_at: '2026-12-20T08:01:00Z' }] : []),
        ],
        space_members: [
          { id: '00000000-0000-4000-8000-0000000000d1', space_id: PERSONAL, user_id: U, display_name: 'Pat', role: 'owner' },
          ...(st.created ? [{ id: '00000000-0000-4000-8000-0000000000d2', space_id: HOME, user_id: U, display_name: 'Pat', role: 'owner' }] : []),
        ],
      };
      const data = rows[table];
      const one = (r.headers()['accept'] || '').includes('vnd.pgrst.object');
      if (table === 'profiles') return json(route, one ? data : [data]);
      if (one && table === 'space_members') {
        const sid = u.searchParams.get('space_id')?.replace(/^eq\./, '');
        return json(route, data.find((m) => m.space_id === sid && m.user_id === U) ?? null);
      }
      return json(route, data ?? []);
    }
    return json(route, {}, 404);
  });
  return { ctx, st };
}

const shot = async (p, lang, form, name) => {
  if (!SHOTS) return;
  await p.waitForTimeout(400);
  const path = `${SHOTS}/${form}-${lang}-${name}${process.env.DARK ? "-dark" : ""}.png`;
  if (name === 'pricing') {
    await p.addStyleTag({ content: '.lp-top { visibility: hidden !important; }' });
    return p.locator('#pricing').screenshot({ path });
  }
  if (name.startsWith('checkout')) {
    // From the plan picker to the pay button and the line under it: everything seen before paying.
    const top = await p.locator('#pro-plans').boundingBox();
    const end = await p.locator('#withdrawal-request').boundingBox();
    await p.addStyleTag({ content: 'nav.nav { visibility: hidden !important; }' });
    return p.screenshot({ path, fullPage: true, clip: { x: 0, y: top.y + (await p.evaluate(() => scrollY)) - 12, width: p.viewportSize().width, height: end.y + end.height - top.y + 24 } });
  }
  await p.screenshot({ path });
};

async function run(b, lang, form) {
  const c = COPY[lang];
  const { ctx, st } = await context(b, lang, form);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const tag = `[${lang} ${form}]`;

  // Pricing: the lifetime ticket and the Pro card both carry their plan in the link.
  await p.goto(B + c.path, { waitUntil: 'networkidle' });
  const pro = p.getByRole('link', { name: c.yearly });
  ok(await pro.getAttribute('href') === '/app/pro?plan=annual', `${tag} Pro card has its own button, carrying the yearly plan`);
  ok(await p.getByText('Early preview').count() === 0 && await p.getByText('Předběžná verze').count() === 0, `${tag} no "Early preview" in the footer`);
  const count = { en: '0 of 100 founding lifetime claimed', cs: '0 z 100' }[lang];
  await p.getByText(count).waitFor();
  ok(await p.locator('.lp-ticket-count').count() === 1, `${tag} the founding counter shows the server's real count, 0 sold included ("${count}")`);
  const ticket = p.getByRole('link', { name: c.ticket });
  await ticket.scrollIntoViewIfNeeded();
  await p.locator('#pricing').scrollIntoViewIfNeeded();
  await shot(p, lang, form, 'pricing');
  await ticket.click();

  // The sign-up card says which plan and price, and that no card is taken yet.
  await p.waitForURL('**/app/pro?plan=lifetime');
  await p.getByRole('heading', { name: c.gateHead }).waitFor({ timeout: 15000 });
  const note = p.getByRole('note', { name: c.yourPlan });
  await note.getByText(c.lifetime).waitFor({ timeout: 10000 });
  ok(true, `${tag} sign-up echoes the plan and price: ${await note.innerText().then((t) => t.replace(/\s+/g, ' '))}`);
  ok(await p.getByText(c.gateLine).isVisible(), `${tag} sign-up says: account first, no card yet`);
  await shot(p, lang, form, 'gate');

  await p.getByRole('textbox', { name: c.name, exact: true }).fill('Pat');
  await p.getByRole('textbox', { name: c.email, exact: true }).fill('pat@example.com');
  await p.getByRole('button', { name: c.create }).click();
  await p.locator('input[autocomplete="one-time-code"]').fill('12345678');

  // Setup (Work skipped, a couple space), then the Pro page with the same plan.
  await p.click(`button:has-text("${c.skip}")`, { timeout: 20000 });
  await p.getByRole('heading', { name: c.who }).waitFor();
  await p.getByRole('radio', { name: c.couple, exact: true }).check({ force: true });
  await p.locator('button', { hasText: /^(Create|Vytvořit)/ }).last().click();
  for (let i = 0; i < 40 && !st.created; i++) await p.waitForTimeout(250);
  ok(!!st.created, `${tag} the first shared space is created`);

  const summary = p.locator('#checkout-summary');
  await summary.waitFor({ timeout: 20000 });
  ok(new URL(p.url()).searchParams.get('plan') === 'lifetime', `${tag} still on the Pro page with plan=lifetime after sign-up and setup`);
  ok(await p.getByRole('radio', { name: /Lifetime|Navždy/ }).isChecked(), `${tag} lifetime is the picked plan`);
  const pay = p.getByRole('button', { name: c.pay });
  await pay.waitFor({ timeout: 15000 }).catch(async (e) => { await p.screenshot({ path: '/tmp/fail.png', fullPage: true }); console.log((await p.locator('main').innerText()).slice(0, 3000)); throw e; });
  await summary.getByText(c.who2).waitFor({ timeout: 10000 });
  const text = (await summary.innerText()).replace(/\s+/g, ' ');
  if (process.env.DEBUG) console.log(text);
  ok(text.includes(c.before) && text.includes(c.currency) && text.includes(c.who2) && text.includes(c.quote), `${tag} "Before you pay": plan, price, currency, who pays, refund rule in the words of /terms`);
  ok(await pay.isEnabled(), `${tag} pay button shows the same price`);
  await summary.scrollIntoViewIfNeeded();
  await shot(p, lang, form, 'checkout-lifetime');

  // Switching to yearly: founding price, renewal and cancelling quoted from /terms.
  await p.getByRole('radio', { name: /^(Annual|Ročně)/ }).first().check({ force: true });
  await summary.getByText(c.renew).waitFor();
  ok(true, `${tag} yearly shows the renewal and cancel lines`);
  await shot(p, lang, form, 'checkout-yearly');
  ok(st.checkout === 0, `${tag} stopped before payment: checkout was never opened`);
  ok(errors.length === 0, `${tag} no page errors: ${JSON.stringify(errors)}`);
  await ctx.close();
}

async function yearlyGate(b) {
  const { ctx } = await context(b, 'en', 'phone');
  const p = await ctx.newPage();
  await p.goto(B + '/', { waitUntil: 'networkidle' });
  await p.getByRole('link', { name: 'Get Pro yearly' }).click();
  await p.waitForURL('**/app/pro?plan=annual');
  await p.getByRole('note', { name: 'Your plan' }).getByText(COPY.en.annualHead).waitFor({ timeout: 10000 });
  ok(true, '[en phone] yearly button: sign-up echoes "Pro yearly, founding price · €39.99 / year" from the server count');
  // Same tab, back on /app: the plan is still on the card; a fresh tab starts plain.
  const f = p;
  await f.goto(B + '/app', { waitUntil: 'networkidle' });
  ok(await f.getByRole('note', { name: 'Your plan' }).count() === 1, '[en phone] the same tab keeps the plan on a later sign-up visit');
  await f.evaluate(() => sessionStorage.clear());
  await f.reload({ waitUntil: 'networkidle' });
  ok(await f.getByRole('note', { name: 'Your plan' }).count() === 0 && await f.getByText('We’ll email you a code. No password. Free forever, no card.').isVisible(), '[en phone] without a plan the sign-up card is unchanged');
  await ctx.close();
}

(async () => {
  const b = await chromium.launch();
  const langs = (process.env.LANGS || 'en,cs').split(',');
  const forms = (process.env.FORMS || 'phone,desktop').split(',');
  for (const lang of langs) for (const form of forms) await run(b, lang, form);
  await yearlyGate(b);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
