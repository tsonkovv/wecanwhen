// WCW-264: tools for AI agents in the visitor's browser (WebMCP). They are offered once per page where the browser has
// document.modelContext (or the older navigator.modelContext, or window.toolManager of the newest draft), nothing happens where it has neither, a link made by an
// agent opens like any other, and making or reading one sends nothing. Dummy names only.
//   BASE_URL=http://localhost:3000 node e2e/page-tools.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const fs = require('node:fs');
const path = require('node:path');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR || 'docs/screenshots';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const NAMES = ['get_help', 'get_prices', 'make_free_time_link', 'read_free_time_link'];

/** As a browser does it: a name is taken until the signal of whoever registered it ends. */
function fakeContext(where) {
  const tools = new Map();
  window.__tools = tools;
  window.__refused = 0;
  const ctx = {
    async registerTool(tool, { signal = tool.signal } = {}) {
      // The newest draft shows an AI only what it is told in words.
      if (where === 'window' && !tool.naturalLanguageProperties?.description) throw new TypeError('no words');
      if (tools.has(tool.name)) { window.__refused++; throw new DOMException('Duplicate tool name', 'InvalidStateError'); }
      tools.set(tool.name, tool);
      signal?.addEventListener('abort', () => tools.delete(tool.name));
    },
  };
  if (where === 'window') { window.toolManager = ctx; return; }
  Object.defineProperty(where === 'document' ? Document.prototype : Navigator.prototype, 'modelContext', { configurable: true, get: () => ctx });
}

async function open(b, where) {
  const ctx = await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB', timezoneId: 'Europe/Prague' }, { early: true });
  for (const rpc of ['count_together_step', 'count_funnel_segment', 'count_funnel_step']) await ctx.route(`**/rest/v1/rpc/${rpc}`, (r) => r.fulfill({ status: 204, body: '' }));
  if (where) await ctx.addInitScript(fakeContext, where);
  const p = await ctx.newPage();
  const errors = [], requests = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && /tool|modelContext/i.test(m.text())) errors.push(m.text()); });
  p.on('request', (r) => requests.push(r.url()));
  return { ctx, p, errors, requests };
}
const registered = async (p) => {
  await p.waitForFunction((n) => window.__tools?.size >= n, NAMES.length, { timeout: 10000 });
  return p.evaluate(() => ({ names: [...window.__tools.keys()].sort(), refused: window.__refused }));
};
const use = (p, name, input) => p.evaluate(([n, i]) => window.__tools.get(n).execute(i), [name, input]);

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch();

  const A = await open(b, 'document');
  for (const url of ['/', '/cs', '/t', '/shifts']) {
    await A.p.goto(B + url);
    const r = await registered(A.p);
    ok(r.names.join() === NAMES.join() && r.refused === 0, `${url}: the four tools are offered once`);
  }
  // Within the site no page is loaded anew: the old page takes its tools back before the next one offers them.
  await A.p.locator('a[href="/t?from=shifts"]').first().click();
  await A.p.locator('form.ft-form').waitFor();
  const moved = await registered(A.p);
  ok(moved.names.join() === NAMES.join() && moved.refused === 0, 'from /shifts to the link page: still each tool once');

  // ---------- make, open, answer, read ----------
  await A.p.goto(B + '/t');
  await registered(A.p);
  await A.p.waitForLoadState('networkidle');
  const [d0, d2] = await A.p.evaluate(() => [0, 2].map((n) => { const d = new Date(); d.setDate(d.getDate() + n); return new Intl.DateTimeFormat('sv-SE').format(d); }));
  const before = A.requests.length;
  const made = await use(A.p, 'make_free_time_link', { name: 'Alex', free: [{ date: d0, parts: ['evening'] }, { date: d2, parts: ['evening'] }] });
  const asked = await use(A.p, 'read_free_time_link', { url: made.url });
  const bad = await use(A.p, 'make_free_time_link', { name: '', free: [] }).catch((e) => e.message);
  await A.p.waitForTimeout(500);
  ok(A.requests.length === before, `making and reading a link sends nothing ${A.requests.slice(before).join(' ')}`);
  ok(made.url.startsWith(`${B}/t#1`) && made.from === 'Alex' && made.days.length === 7, `a link was made: ${made.url.slice(0, 40)}…`);
  ok(asked.from === 'Alex' && asked.answered === false && !/evening/.test(JSON.stringify(asked)), 'read back, it says who asks and keeps the times hidden');
  ok(/name is missing/.test(bad), 'a wrong input says what is missing');

  const S = await open(b, 'document');
  await S.p.goto(made.url);
  await S.p.getByRole('heading', { name: /Alex wants to know when you’re both free/ }).waitFor();
  ok(true, 'the link opens on /t and asks in the name of Alex');
  await S.p.screenshot({ path: path.join(SHOTS, 'page-tools-made-link.png') });
  await S.p.getByRole('button', { name: 'Pick exact days instead' }).click();
  await S.p.getByLabel('Your name').fill('Sam');
  for (const i of [2, 6]) await S.p.locator('button.ft-cell').nth(i).click();
  await S.p.getByRole('button', { name: 'Show our overlap' }).click();
  await S.p.getByTestId('best-bet').waitFor();
  const back = await S.p.getByRole('textbox', { name: 'Link', exact: true }).inputValue();
  const both = await use(S.p, 'read_free_time_link', { url: back });
  ok(both.people.join() === 'Alex,Sam' && JSON.stringify(both.together) === JSON.stringify([[{ date: d0, parts: ['evening'] }]]), 'the answered link gives both names and only the evening they share');

  // ---------- prices and help, from the file the build made ----------
  const price = await use(A.p, 'get_prices', { currency: 'CZK' });
  ok(price.currency === 'CZK' && price.prices.proMonthly > 0, 'prices come in the currency asked for');
  const help = await use(A.p, 'get_help', { topic: 'link' });
  ok(help.answers.length > 0 && help.answers.every((a) => a.q && a.a), 'help answers come for a topic');
  ok(!A.errors.length && !S.errors.length, `no page errors ${A.errors.concat(S.errors).join(' | ')}`);
  await A.ctx.close();
  await S.ctx.close();

  // ---------- the older place, the newest one, and none at all ----------
  for (const [where, name] of [['navigator', 'navigator.modelContext'], ['window', 'window.toolManager']]) {
    const N = await open(b, where);
    for (const url of ['/', '/cs', '/t', '/cs/t/weekends', '/about', '/shifts']) {
      await N.p.goto(B + url);
      const r = await registered(N.p);
      ok(r.names.join() === NAMES.join() && r.refused === 0, `${url}: offered once on ${name}`);
    }
    ok(!N.errors.length, `no page errors ${N.errors.join(' | ')}`);
    await N.ctx.close();
  }

  const O = await open(b, '');
  const scripts = [];
  O.p.on('response', async (r) => { if (/\.js(\?|$)/.test(r.url())) scripts.push(await r.text().catch(() => '')); });
  for (const url of ['/', '/cs', '/t', '/shifts']) {
    await O.p.goto(B + url);
    await O.p.getByRole('heading', { level: 1 }).first().waitFor();
    await O.p.waitForLoadState('networkidle');
  }
  ok(scripts.length > 0 && !scripts.some((s) => s.includes('make_free_time_link')), 'without such a place the tools are never loaded');
  ok(!O.errors.length, `no page errors ${O.errors.join(' | ')}`);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
