// Free Together (WCW-032): the no-signup loop between two phones.
// Sender marks a week and gets a link; a fresh phone answers in the browser,
// sees the overlap, saves the card, adds a plan, keeps it as a space.
// Also: nothing about the week reaches the server, damaged links, tap targets, timing.
// And what a third reading of the link found (WCW-251), each step on its own phones: see THIRD below.
//   BASE_URL=http://localhost:3000 node e2e/together.cjs   (ONLY=look,drafts,names,namesake,card,seen,ideas,typed,night,grid: those steps alone)
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const fs = require('node:fs');
const path = require('node:path');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR || 'docs/screenshots';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

async function phone(b, opts = {}) {
  const ctx = await quiet(b, { ...devices['iPhone 13'], ...opts }, { early: true });
  // Copy and Send really reach the clipboard (the waiting card only starts once they do).
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  const p = await ctx.newPage();
  const errors = [];
  const requests = [];
  const counts = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('request', (r) => requests.push(r.url()));
  // A cloud-configured build (Release) also sends the aggregate step counter
  // (WCW-033) to Supabase. Answer it here so tests never add to the live
  // numbers, and record each body so the privacy check below can inspect it.
  await ctx.route('**/rest/v1/rpc/count_together_step', (route) => {
    counts.push(route.request().postData() || '');
    route.fulfill({ status: 204, body: '' });
  });
  return { ctx, p, errors, requests, counts };
}

const tap = (p, label) => p.getByRole('button', { name: label, exact: true }).click();

// ---------- what a third reading found (WCW-251) ----------

/** A phone in Prague at that moment, Saturday 26 December 2026 in the morning unless said otherwise; `store`: what it keeps already. */
const at = (day, time = '10:00') => new Date(`${day}T${time}:00+01:00`);
async function then(b, { when = at('2026-12-26'), store = {} } = {}) {
  const ctx = await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB', timezoneId: 'Europe/Prague' });
  await ctx.addInitScript((store) => {
    // Once, not on every page: what the page does to it stays.
    try { if (!sessionStorage.getItem('kept')) for (const [k, v] of Object.entries(store)) localStorage.setItem(k, v); sessionStorage.setItem('kept', '1'); } catch {}
    Object.defineProperty(navigator, 'share', { configurable: true, value: async () => {} });
  }, store);
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.clock.setFixedTime(when);
  return { ctx, p, errors };
}
/** A link as it is sent: people as [name, one hex digit a day, votes], 1 morning, 2 afternoon, 4 evening, 8 night. */
const linkOf = (people, ideas = [], week = '2026-12-26') => `${B}/t#2${Buffer.from(JSON.stringify([week, 'w', people, ideas])).toString('base64url')}`;
const inside = async (p) => { const [, , people, ideas] = JSON.parse(Buffer.from((await p.getByRole('textbox', { name: 'Link' }).inputValue()).split('#2')[1], 'base64url').toString()); return { people, ideas }; };
const heading = (p) => p.locator('h1').innerText();
const marked = (p) => p.locator('button.ft-cell').evaluateAll((all) => all.flatMap((c, i) => (c.getAttribute('aria-pressed') === 'true' ? [i] : [])).join());
const ticked = (p, sel) => p.locator(`${sel}[aria-pressed=true]`).evaluateAll((all) => all.map((e) => e.querySelector('span').firstChild.textContent.trim()).join());
const cardText = async (p) => (await p.getByTestId('link-status').innerText()).replace(/\s+/g, ' ');
const evenings = (p) => p.getByRole('button', { name: /^Evenings/ });
const get = (p, key) => p.evaluate((k) => localStorage.getItem(k), key);
/** Another link in the same tab, as from a chat. */
const open = async (p, url) => { await p.goto('about:blank'); await p.goto(url); await p.locator('.ft-main h1').waitFor(); await p.locator('.ft-fallback').waitFor({ state: 'detached' }); };
const send = async (p, label = 'Send the link') => { await tap(p, label); await p.waitForTimeout(150); };

const THIRD = {
  // The result first, then an answer: it is this phone's own.
  async look(b) {
    const { ctx, p, errors } = await then(b);
    await open(p, linkOf([['Ana', '4040000', '1'], ['Sam', '4000000', '1']], ['Dinner']));
    await tap(p, 'Already answered? See the result');
    await tap(p, 'Add someone else on this phone');
    await evenings(p).click();
    await p.getByLabel('Your name').fill('Robin');
    await tap(p, 'Show our overlap');
    await p.locator('.ft-keep').waitFor();
    ok(await get(p, 'wcw-together-name') === 'Robin', 'looked at the result first, then answered: this phone knows who answered on it');
    await p.reload();
    await p.locator('.ft-main h1').waitFor();
    ok(!/want to find time/.test(await heading(p)) && await p.getByText('The others can’t see this until you send it back.').isVisible(), 'opened again: the result, still to be sent, not the questions');
    await tap(p, 'Add someone else on this phone');
    ok(await p.getByLabel('Your name').inputValue() === '', 'the next one on this phone is somebody else');
    await evenings(p).click();
    await p.getByLabel('Your name').fill('Kim');
    await tap(p, 'Show our overlap');
    await p.locator('.ft-keep').waitFor();
    ok(await get(p, 'wcw-together-name') === 'Robin' && (await inside(p)).people.length === 4, 'and it stays Robin’s');
    ok(!errors.length, `no page errors ${errors.join('; ')}`);
    await ctx.close();
    // Ana hands her phone over before she has answered herself: it stays hers.
    const A = await then(b, { store: { 'wcw-together-name': 'Ana' } });
    await open(A.p, linkOf([['Cleo', '4040000', '0'], ['Dan', '4000000', '0']]));
    await tap(A.p, 'Already answered? See the result');
    await tap(A.p, 'Add someone else on this phone');
    await evenings(A.p).click();
    await A.p.getByLabel('Your name').fill('Ben');
    await tap(A.p, 'Show our overlap');
    await A.p.locator('.ft-keep').waitFor();
    ok(await get(A.p, 'wcw-together-name') === 'Ana', 'Ben answers on Ana’s phone before she does: the phone stays Ana’s');
    await A.p.reload();
    await A.p.locator('.ft-keep').waitFor();
    ok(await A.p.getByText('The others can’t see this until you send it back.').isVisible(), 'and after a reload his answer is still there to be sent');
    await A.ctx.close();
  },
  // An answer in progress belongs to its link.
  async drafts(b) {
    const one = linkOf([['Ana', '4040000', '3']], ['Dinner', 'Cinema']), two = linkOf([['Ana', '0040000', '3']], ['A walk', 'Bowling']);
    const { ctx, p, errors } = await then(b);
    await open(p, one);
    await evenings(p).click();
    await tap(p, 'Dinner');
    await open(p, two);
    ok(await ticked(p, 'button.ft-idea') === '', 'another link from Ana that day: nothing is ticked that wasn’t tapped');
    ok(await ticked(p, '.ft-answer-chip') === 'Evenings', 'the evenings are the same evenings, so they are there');
    await tap(p, 'Bowling');
    await p.getByLabel('Your name').fill('Sam');
    await tap(p, 'Show our overlap');
    await p.locator('.ft-keep').waitFor();
    ok((await inside(p)).people[1][2] === '2', 'Sam is in for Bowling alone');
    await open(p, one);
    ok(await p.getByText('Picked up where you left off.').isVisible() && await ticked(p, 'button.ft-idea') === 'Dinner' && await ticked(p, '.ft-answer-chip') === 'Evenings', 'the first link still has its half-finished answer');
    // Ana corrects her times and turns the ideas round.
    await open(p, linkOf([['Ana', '4040100', '3']], ['Cinema', 'Dinner']));
    ok(await ticked(p, '.ft-answer-chip') === 'Evenings' && await ticked(p, 'button.ft-idea') === 'Dinner', 'a corrected link: the times are still marked, and Dinner is still Dinner');
    ok(!errors.length, `no page errors ${errors.join('; ')}`);
    await ctx.close();
    // As the live version keeps it: by day and name, votes by their place.
    const old = JSON.stringify([{ link: '2026-12-26|week|ana', name: 'Sam', chips: ['evenings'], taps: Array(28).fill(false), votes: [true, false], added: [], at: at('2026-12-26', '09:00').getTime() }]);
    const L = await then(b, { store: { 'wcw-together-drafts': old } });
    await open(L.p, one);
    ok(await ticked(L.p, '.ft-answer-chip') === 'Evenings' && await L.p.getByLabel('Your name').inputValue() === 'Sam', 'an answer the live version kept: times and name are there');
    ok(await ticked(L.p, 'button.ft-idea') === '' && !L.errors.length, 'its votes had no idea to go with, so none is guessed');
    await L.ctx.close();
  },
  // Two people of one name.
  async names(b) {
    const { ctx, p } = await then(b, { store: { 'wcw-together-name': 'Alex' } });
    await open(p, linkOf([['Alex', '4040000', '1']], ['Dinner']));
    await tap(p, 'Is this link from someone else? Answer it');
    ok(await heading(p) === 'Alex wants to know when you’re both free', 'the other Alex can answer');
    await evenings(p).click();
    await p.getByLabel('Your name').fill('Alex');
    await tap(p, 'Show our overlap');
    ok(await p.getByRole('alert').filter({ hasText: /already called Alex/ }).isVisible(), 'but not in the first one’s place');
    await p.getByLabel('Your name').fill('Alex B.');
    await tap(p, 'Show our overlap');
    await p.getByTestId('best-bet').waitFor();
    ok((await inside(p)).people.map((x) => x[0]).join() === 'Alex,Alex B.' && await get(p, 'wcw-together-name') === 'Alex B.', 'Alex and Alex B.');
    await p.reload();
    await p.getByRole('button', { name: 'Send it back' }).waitFor();
    await ctx.close();
    // Whoever made it isn't asked, sent or not, also after a reload.
    const M = await then(b);
    await M.p.goto(B + '/t');
    await M.p.locator('button.ft-cell').nth(6).click();
    await M.p.getByLabel('Your name').fill('Alex');
    await tap(M.p, 'Get my link');
    await M.p.getByRole('button', { name: 'Send the link' }).waitFor();
    const asks = () => M.p.getByRole('button', { name: /from someone else/ }).count();
    const now = await asks();
    await M.p.reload();
    await M.p.getByRole('button', { name: 'Send the link' }).waitFor();
    ok(now + await asks() === 0, 'the phone that made the link isn’t asked');
    await M.ctx.close();
  },
  // Somebody else on Ana's phone, who is called Ana too.
  async namesake(b) {
    const A = await then(b, { store: { 'wcw-together-name': 'Ana' } });
    await open(A.p, linkOf([['Ana', '4040000', '0'], ['Sam', '4000000', '0']]));
    await tap(A.p, 'Add someone else on this phone');
    await tap(A.p, 'Pick exact days instead');
    await A.p.locator('button.ft-cell').nth(9).click();
    await A.p.getByLabel('Your name').fill('ana');
    await tap(A.p, 'Show our overlap');
    ok(await A.p.getByRole('alert').filter({ hasText: /already called ana/ }).isVisible(), 'a second Ana on Ana’s phone doesn’t take the first one’s place');
    await A.ctx.close();
  },
  // The status card: until when, and which link it is about.
  async card(b) {
    const { ctx, p } = await then(b, { when: at('2026-12-26', '08:00') });
    const make = async (cell) => {
      await open(p, B + '/t');
      await p.locator('button.ft-cell').nth(cell).click();
      await p.getByLabel('Your name').fill('Ana');
      await tap(p, 'Get my link');
      await send(p);
    };
    await make(0);
    await open(p, B + '/t');
    ok(/Works until 26 December\./.test(await cardText(p)), 'this morning alone is marked: it doesn’t work until tonight');
    await p.clock.setFixedTime(at('2026-12-26', '09:00'));
    await make(2);
    await open(p, B + '/t');
    ok(/Sent just now\. .*Works until tonight\./.test(await cardText(p)), 'this evening is: until tonight');
    await tap(p, 'Stop reminding me');
    ok(!(await p.getByTestId('link-status').count()), 'Stop reminding me: one tap, also with two links of that day');
    await open(p, B + '/t');
    ok(!(await p.getByTestId('link-status').count()), 'nothing comes back on the next visit');
    await ctx.close();
  },
  // As the live version kept an answer: seen, with the link that went out.
  async seen(b) {
    const solo = linkOf([['Ana', '4040000', '0']]);
    const old = JSON.stringify([{ code: solo.split('#')[1], key: '2026-12-26|week|ana', at: at('2026-12-26', '08:00').getTime(), until: '2027-01-01', answeredAt: at('2026-12-26', '09:00').getTime() }]);
    const L = await then(b, { store: { 'wcw-together-name': 'Ana', 'wcw-together-sent': old } });
    await open(L.p, B + '/t');
    const said = await cardText(L.p);
    ok(/^They answered .*Open the link they sent back to see your overlap\./.test(said) && !/See our overlap/.test(said) && await L.p.getByRole('link', { name: 'Open my link' }).evaluate((a) => a.href) === solo, 'an answer the live version saw: the card doesn’t promise the overlap in a link without it');
    await open(L.p, linkOf([['Ana', '4040000', '0'], ['Sam', '4000000', '0']]));
    await open(L.p, B + '/t');
    ok(await L.p.getByRole('link', { name: 'See our overlap' }).isVisible(), 'the answer opened again: See our overlap');
    await L.ctx.close();
  },
  // One's own misspelt idea goes again.
  async ideas(b) {
    const { ctx, p } = await then(b, { store: { 'wcw-together-name': 'Sam' } });
    await open(p, linkOf([['Ana', '4000000', '3'], ['Sam', '0200000', '1']], ['Dinner', 'Cinema']));
    await tap(p, 'Compare next week');
    await p.getByLabel('Add an idea').fill('Bwoling');
    await tap(p, 'Add');
    await tap(p, 'Get my link');
    // Looked at as the others see it first, which opens the page anew.
    await p.getByRole('link', { name: 'See what they see' }).or(p.getByRole('button', { name: 'See what they see' })).click();
    await p.getByText('Preview: this is what they see.').waitFor();
    await p.getByRole('link', { name: 'Back to my link' }).or(p.getByRole('button', { name: 'Back to my link' })).click();
    await tap(p, 'Edit times');
    ok(await ticked(p, 'button.ft-idea') === 'Dinner', 'Edit times on a next-week link: the votes as they were');
    await tap(p, 'Remove Bwoling');
    await p.getByLabel('Add an idea').fill('Bowling');
    await tap(p, 'Update my link');
    await p.getByRole('button', { name: 'Edit times' }).waitFor();
    const fixed = await inside(p);
    ok(fixed.ideas.join() === 'Dinner,Cinema,Bowling' && fixed.people[0][2] === '5', 'one’s own misspelt idea can be taken back');
    await ctx.close();
  },
  // An idea typed though it is on the list counts.
  async typed(b) {
    for (const add of [false, true]) {
      const S = await then(b);
      await open(S.p, linkOf([['Ana', '4040000', '1']], ['Dinner']));
      await evenings(S.p).click();
      await S.p.getByLabel('Add an idea').fill('dinner');
      if (add) { await tap(S.p, 'Add'); ok(await ticked(S.p, 'button.ft-idea') === 'Dinner', '“dinner” added where Dinner is on the list: Dinner is ticked'); }
      await S.p.getByLabel('Your name').fill('Sam');
      await tap(S.p, 'Show our overlap');
      await S.p.getByTestId('best-bet').waitFor();
      const got = await inside(S.p);
      ok(got.ideas.join() === 'Dinner' && got.people[1][2] === '1', add ? 'and Sam is in for it' : '“dinner” still in the box: Sam is in for Dinner');
      await S.ctx.close();
    }
  },
  // Friday night, the last of the link, runs until the morning.
  async night(b) {
    const { ctx, p } = await then(b, { when: at('2027-01-02', '00:30'), store: { 'wcw-together-name': 'Ana' } });
    const both = linkOf([['Ana', '0000008', '0'], ['Sam', '0000008', '0']]), solo = linkOf([['Ana', '0000008', '0']]);
    await open(p, both);
    ok(await p.getByTestId('best-bet').isVisible() && /Fri night/.test(await p.getByTestId('best-bet').innerText()), 'in the middle of the last night: the best bet, not “This week is over”');
    await open(p, solo);
    await send(p);
    await open(p, B + '/t');
    ok(/Works until tonight\./.test(await cardText(p)), 'and the card is still about it');
    await p.clock.setFixedTime(at('2027-01-02', '05:30'));
    await open(p, both);
    ok(await heading(p) === 'This week is over', 'in the morning it is over');
    await ctx.close();
  },
  // The next week's grid stays with its place in the browser's history.
  async grid(b) {
    const { ctx, p, errors } = await then(b, { store: { 'wcw-together-name': 'Sam' } });
    await open(p, linkOf([['Ana', '4000000', '3'], ['Sam', '0200000', '1']], ['Dinner', 'Cinema']));
    await tap(p, 'Compare next week');
    await p.locator('button.ft-cell').nth(18).click();
    await tap(p, 'Cinema');
    const as = async () => `${await heading(p)} ${await marked(p)} ${await ticked(p, 'button.ft-idea')}`;
    const before = await as();
    await p.goBack();
    await p.getByRole('button', { name: 'Compare next week' }).waitFor();
    await p.goForward();
    await p.locator('form.ft-form').waitFor();
    ok(await as() === before && /2 Jan – 8 Jan/.test(before), `Back and Forward: ${before}`);
    await p.reload();
    await p.locator('form.ft-form').waitFor();
    ok(await as() === before, 'the same after a reload');
    await tap(p, 'Get my link');
    await tap(p, 'Start over');
    ok(/this week/.test(await heading(p)) && await marked(p) === '', 'Start over starts empty');
    ok(!errors.length, `no page errors ${errors.join('; ')}`);
    await ctx.close();
  },
};

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch();
  const only = process.env.ONLY?.split(',') ?? Object.keys(THIRD);
  for (const k of only) { console.log(`— ${k}`); await THIRD[k](b); }
  if (process.env.ONLY) return b.close();

  // ---------- sender ----------
  const A = await phone(b);
  await A.p.goto(B + '/');
  await A.p.getByRole('link', { name: /make my free-time link/i }).first().click();
  await A.p.waitForURL(/\/t$/);
  ok(await A.p.getByRole('heading', { level: 1, name: /when are we both free/i }).isVisible(), 'landing links to Free Together');
  await A.p.locator('form.ft-form').waitFor();

  ok(await A.p.getByText(/each person’s own local time\. Yours: /).isVisible(), 'says the times are local, with the time zone');
  await A.p.getByRole('button', { name: /get my link/i }).click();
  ok(await A.p.getByRole('alert').filter({ hasText: /at least one/i }).isVisible(), 'asks for at least one free time first (the grid comes first)');

  // Evenings all week, plus one Saturday-ish morning (day 5)
  await A.p.getByRole('button', { name: 'Evening every day' }).click();
  const cells = A.p.locator('button.ft-cell');
  ok(await cells.count() === 28, '7 days × 4 parts to tap');
  await cells.nth(5 * 4 + 0).click();
  ok(await A.p.getByText('8 of 28 times marked free.').isVisible(), 'counts what is marked');
  await A.p.getByLabel('Your name').fill('');
  await A.p.getByRole('button', { name: /get my link/i }).click();
  ok(await A.p.getByRole('alert').filter({ hasText: /your name/i }).isVisible(), 'then asks for a name');
  await A.p.waitForTimeout(600);
  const nameBox = await A.p.getByLabel('Your name').boundingBox();
  const barTop = await A.p.locator('.ft-bar').evaluate((e) => e.getBoundingClientRect().top);
  ok(await A.p.evaluate(() => document.activeElement?.getAttribute('autocomplete')) === 'given-name' && nameBox.y > 0 && nameBox.y + nameBox.height <= barTop, 'the name field is scrolled into view above the button and gets the cursor');
  await A.p.getByLabel('Your name').fill('Alex');
  await A.p.getByRole('button', { name: /get my link/i }).click();
  await A.p.getByRole('heading', { name: /now send it to your person/i }).waitFor();
  let link = await A.p.getByRole('textbox', { name: 'Link' }).inputValue();
  ok(/\/t#1[A-Za-z0-9_-]+$/.test(link) && link.length < 300, `link carries the week in the #fragment (${link.length} chars)`);
  await A.p.screenshot({ path: path.join(SHOTS, 'together-1-link.png') });

  // Funnel brief 2026-12-19: a summary to check, Edit times, and what the other person will see.
  ok(await A.p.getByRole('heading', { name: 'Your free times in this link' }).isVisible() && await A.p.locator('.ft-summary li').count() >= 2, 'summary of the marked times before sending');
  await A.p.getByRole('button', { name: 'Edit times' }).click();
  await A.p.getByText('8 of 28 times marked free.').waitFor();
  ok(await A.p.getByLabel('Your name').inputValue() === 'Alex', 'Edit times goes back with everything still marked');
  await cells.nth(5 * 4 + 1).click();
  await A.p.getByRole('button', { name: /update my link/i }).click();
  await A.p.getByRole('heading', { name: /now send it to your person/i }).waitFor();
  const link2 = await A.p.getByRole('textbox', { name: 'Link' }).inputValue();
  ok(link2 !== link, 'the edited times make a new link');
  link = link2;
  ok(await A.p.locator('details.ft-install').count() === 0, 'no install row before the link went out');
  const pv = await A.ctx.newPage();
  await pv.goto(link2.replace('/t#', '/t?preview=1#'));
  ok(await pv.getByText('Preview: this is what they see.').isVisible() && await pv.getByRole('heading', { name: /Alex wants to know when you’re both free/ }).isVisible(), 'See what they see shows the other person’s screen');
  ok(await pv.getByRole('button', { name: /show our overlap/i }).isDisabled(), 'and nothing can be sent from the preview');
  if (SHOTS) await pv.screenshot({ path: path.join(SHOTS, 'together-preview.png') });
  await pv.close();

  // WCW-157 partner loop: the link this phone sent waits quietly, nudges after a day.
  ok(await A.p.getByText(/This link works until /).isVisible(), 'says how long the link works');
  // Fix batch 2026-12-20, item 7: a link that was only made (not sent or copied) doesn't start the wait.
  const peek = await A.ctx.newPage();
  await peek.goto(B + '/t');
  await peek.locator('form.ft-form').waitFor();
  ok(!(await peek.getByRole('heading', { name: 'Waiting on your link' }).count()), 'Get my link alone does not show Waiting on your link');
  await peek.close();
  await A.p.getByRole('button', { name: 'Copy', exact: true }).click();
  await A.p.getByText('Link copied. Paste it into your chat.').waitFor();
  await A.p.goto(B + '/t');
  await A.p.getByRole('heading', { name: 'Your link is ready' }).waitFor();
  ok(await A.p.getByText(/Copied just now\./).isVisible(), 'fresh /t shows the link that was copied, and says copied, not sent (WCW-248)');
  // From here on it was sent, as through the share sheet (e2e/recover.cjs walks that).
  await A.p.evaluate(() => {
    const list = JSON.parse(localStorage.getItem('wcw-together-sent'));
    delete list[0].copied;
    localStorage.setItem('wcw-together-sent', JSON.stringify(list));
  });
  await A.p.reload();
  await A.p.getByRole('heading', { name: 'Waiting on your link' }).waitFor();
  ok(await A.p.getByText(/Sent just now\./).isVisible(), 'fresh /t shows the link it is waiting on');
  ok(!(await A.p.getByRole('button', { name: 'Nudge them' }).count()), 'no nudge in the first day');
  ok(await A.p.getByRole('button', { name: 'Send again' }).isVisible(), 'P0-1: resend through the share sheet any time');
  ok(/Works until /.test(await A.p.getByTestId('link-until').innerText()), 'P0-1: the status card shows how long the link works');
  ok(await A.p.locator('.ft-steps li.is-done').count() === 1, 'P0-1: sent ✓, answered not yet');
  await A.p.evaluate(() => {
    const list = JSON.parse(localStorage.getItem('wcw-together-sent'));
    list[0].at -= 25 * 3600 * 1000;
    localStorage.setItem('wcw-together-sent', JSON.stringify(list));
  });
  await A.p.reload();
  await A.p.getByRole('heading', { name: 'No answer yet?' }).waitFor();
  ok(await A.p.getByRole('button', { name: 'Nudge them' }).isVisible(), 'after a day: Nudge them');
  ok(await A.p.getByRole('link', { name: 'Open my link' }).evaluate((a) => a.href) === link, 'Open my link is the same link');
  await A.p.screenshot({ path: path.join(SHOTS, 'together-1b-nudge.png') });

  // ---------- guest on a fresh phone ----------
  const G = await phone(b);
  const t0 = Date.now();
  await G.p.goto(link);
  await G.p.getByRole('heading', { name: /alex wants to know when you’re both free/i }).waitFor();
  ok(await G.p.getByText(/times stay hidden until you answer/).isVisible(), 'guest sees who asked, not their times');
  // Roadmap A1: chips first, the grid one tap away.
  ok(await G.p.getByRole('button', { name: 'Evenings' }).isVisible() && !(await G.p.locator('button.ft-cell').count()), 'guest gets quick chips first, no grid');
  await G.p.screenshot({ path: path.join(SHOTS, 'together-2-guest.png') });
  await G.p.getByRole('button', { name: 'Pick exact days instead' }).click();
  await G.p.getByLabel('Your name').fill('alex');
  await G.p.locator('button.ft-cell').nth(2).click();
  await G.p.getByRole('button', { name: /show our overlap/i }).click();
  ok(await G.p.getByRole('alert').filter({ hasText: /already called/i }).isVisible(), 'a name already in the link is refused');
  await G.p.getByLabel('Your name').fill('Sam');
  // Sam: evenings of day 1 and 3 + late night after day 3, and day 5 morning
  const gc = G.p.locator('button.ft-cell');
  await gc.nth(2).click(); // un-tap day 0 evening again
  for (const i of [1 * 4 + 2, 3 * 4 + 2, 3 * 4 + 3, 5 * 4 + 0]) await gc.nth(i).click();
  await G.p.getByRole('button', { name: /show our overlap/i }).click();
  await G.p.getByRole('heading', { level: 1, name: '2 evenings together this week' }).waitFor();
  const secs = (Date.now() - t0) / 1000;
  ok(secs < 45, `guest flow done in ${secs.toFixed(1)} s (scripted)`);
  ok(await G.p.locator('span.ft-cell.is-shared').count() === 3, 'three shared blocks light up');
  const bestBet = G.p.getByTestId('best-bet');
  ok(await bestBet.isVisible() && /Best bet/.test(await bestBet.innerText()), 'P0-1: the best bet comes first, with one tap to plan it');
  const order = await G.p.evaluate(() => { const b = document.querySelector('[data-testid="best-bet"]'); const k = document.querySelector('.ft-keep'); return !!b && !!k && !!(b.compareDocumentPosition(k) & Node.DOCUMENT_POSITION_FOLLOWING); });
  ok(order, 'P0-1: the soft sign-up (Keep it) only comes after the result');
  await G.p.waitForTimeout(1200);
  await G.p.screenshot({ path: path.join(SHOTS, 'together-3-result.png'), fullPage: true });

  // nothing about the week or names left the phone
  // The only other host allowed is the step counter, and its body is just {"p_step": "<step>"}.
  const isCounter = (u) => new URL(u).pathname === '/rest/v1/rpc/count_together_step';
  const leaked = [...A.requests, ...G.requests].filter((u) => /Alex|Sam|#1/.test(decodeURIComponent(u)) || (!u.startsWith(B) && !isCounter(u)));
  const badCounts = [...A.counts, ...G.counts].filter((b) => !/^\{"p_step":"[a-z_]+"\}$/.test(b));
  ok(leaked.length === 0 && badCounts.length === 0, 'no request carries names or the week, and nothing goes to another host except the step counter (step name only)');

  // card: falls back to download in desktop-less headless (no file sharing)
  const [dl] = await Promise.all([G.p.waitForEvent('download'), G.p.getByRole('button', { name: /save for story/i }).click()]);
  const png = path.join(SHOTS, 'together-card-story.png');
  await dl.saveAs(png);
  const size = fs.statSync(png).size;
  const dims = await G.p.evaluate(async (u) => { const i = new Image(); i.src = u; await i.decode(); return [i.naturalWidth, i.naturalHeight]; }, 'data:image/png;base64,' + fs.readFileSync(png).toString('base64'));
  ok(dims[0] === 1080 && dims[1] === 1920 && size > 20_000, `story card is 1080×1920 (${Math.round(size / 1024)} KB)`);
  const [dl2] = await Promise.all([G.p.waitForEvent('download'), G.p.getByRole('button', { name: /save square/i }).click()]);
  await dl2.saveAs(path.join(SHOTS, 'together-card-square.png'));
  ok(true, 'square card saves too');

  const [ics] = await Promise.all([G.p.waitForEvent('download'), G.p.getByRole('button', { name: 'Plan it: add to my calendar' }).click()]);
  await G.p.getByText('Added. Send the result back so they have it too.').waitFor();
  const icsText = fs.readFileSync(await ics.path(), 'utf8');
  ok(/BEGIN:VEVENT/.test(icsText) && /Together: Alex & Sam/.test(icsText), 'best window saves as a calendar event');

  const tooSmall = await G.p.evaluate(() => [...document.querySelectorAll('main button, main a[href], main input')]
    .filter((e) => e.offsetParent && e.getBoundingClientRect().height < 44 && e.type !== 'checkbox').map((e) => e.textContent.trim() || e.getAttribute('aria-label')));
  ok(tooSmall.length === 0, `result controls are at least 44 px tall${tooSmall.length ? ': ' + tooSmall.join(', ') : ''}`);

  // ---------- sender opens the link sent back ----------
  const back = await G.p.getByRole('textbox', { name: 'Link' }).inputValue();
  await A.p.goto(back);
  await A.p.getByRole('heading', { level: 1, name: '2 evenings together this week' }).waitFor();
  ok(true, 'sender opens the link sent back and goes straight to the result');
  await A.p.goto(B + '/t');
  await A.p.getByTestId('link-status').waitFor();
  ok(!(await A.p.getByRole('heading', { name: /No answer yet|Waiting on your link/ }).count()), 'an answer ends the wait');
  ok(await A.p.getByRole('heading', { name: 'They answered' }).isVisible() && await A.p.getByRole('link', { name: 'See our overlap' }).isVisible(), 'P0-1: the status card says they answered, one tap to the overlap');
  await A.p.waitForTimeout(800);
  await A.p.getByTestId('link-status').screenshot({ path: path.join(SHOTS, 'together-status-answered.png') });
  await A.p.goto(back);
  await A.p.getByRole('heading', { level: 1, name: '2 evenings together this week' }).waitFor();

  // ---------- guest keeps it as a space ----------
  ok(!(await G.p.getByRole('button', { name: 'Sam', exact: true }).count()), 'knows which one is this phone, so it doesn’t ask (WCW-252)');
  await G.p.getByRole('button', { name: /keep it in wecanwhen/i }).click();
  await G.p.waitForURL(/\/app\/find-time/);
  await G.p.getByRole('heading', { name: 'Find time' }).waitFor();
  const data = await G.p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')));
  const sp = data.spaces.find((s) => s.kind === 'couple');
  ok(data.profile.name === 'Sam' && sp && sp.name === 'Sam & Alex', 'fresh phone is set up with a couple space "Sam & Alex"');
  ok(data.availability.filter((a) => a.spaceId === sp.id).length > 0, 'both weeks are in Find time');
  await G.p.waitForTimeout(500);
  await G.p.screenshot({ path: path.join(SHOTS, 'together-4-kept.png') });

  // ---------- roadmap A1: a 10-second answer with chips, kept if they leave ----------
  const Q = await phone(b);
  const q0 = Date.now();
  await Q.p.goto(link);
  await Q.p.getByRole('button', { name: 'Evenings' }).click();
  ok(await Q.p.getByRole('button', { name: 'Evenings' }).getAttribute('aria-pressed') === 'true', 'a chip marks every evening at once');
  await Q.p.reload();
  await Q.p.getByText('Picked up where you left off.').waitFor();
  ok(await Q.p.getByRole('button', { name: 'Evenings' }).getAttribute('aria-pressed') === 'true', 'leaving and coming back keeps the answer');
  await Q.p.getByRole('button', { name: 'The weekend' }).click();
  await Q.p.getByLabel('Your name').fill('Kim');
  await Q.p.screenshot({ path: path.join(SHOTS, 'together-2b-quick-answer.png') });
  await Q.p.getByRole('button', { name: /show our overlap/i }).click();
  await Q.p.getByRole('heading', { level: 1 }).filter({ hasText: /together|overlap|free/i }).waitFor();
  const qs = (Date.now() - q0) / 1000;
  ok(qs < 10, `chip answer done in ${qs.toFixed(1)} s, reload included (scripted)`);
  // The counter only exists in builds with an account backend (e2e:cloud); the plain build sends nothing.
  if (Q.counts.length) ok(Q.counts.some((c) => c.includes('answer_chips')) && Q.counts.some((c) => c.includes('answer_resumed')), 'counts a chips-only answer and a resumed one (step names only)');
  ok(!(await Q.p.evaluate(() => localStorage.getItem('wcw-together-drafts'))), 'the saved answer is gone once sent');
  await Q.p.waitForTimeout(900);
  await Q.p.screenshot({ path: path.join(SHOTS, 'together-2c-quick-result.png') });

  // ---------- zero overlap + damaged link ----------
  const Z = await phone(b, { colorScheme: 'dark' });
  await Z.p.goto(link);
  await Z.p.getByLabel('Your name').fill('Robin');
  await Z.p.getByRole('button', { name: 'Pick exact days instead' }).click();
  await Z.p.locator('button.ft-cell').nth(0).click();
  await Z.p.getByRole('button', { name: /show our overlap/i }).click();
  await Z.p.getByRole('heading', { level: 1, name: 'No time together this week' }).waitFor();
  ok(true, 'no overlap gets its own verdict');
  await Z.p.waitForTimeout(800);
  await Z.p.screenshot({ path: path.join(SHOTS, 'together-5-zero-dark.png') });

  await Z.p.goto(link.slice(0, -6) + '!!!');
  ok(await Z.p.getByRole('heading', { name: /link looks damaged/i }).isVisible(), 'a damaged link explains itself');

  const errs = [...A.errors, ...G.errors, ...Q.errors, ...Z.errors];
  ok(errs.length === 0, `no page errors${errs.length ? ': ' + errs.join(' | ') : ''}`);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
