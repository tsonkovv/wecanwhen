// Costs together, on Free (WCW-216): what you write, you can read.
//   1. Every kind in "Add something" can be read back afterwards, on Free, alone and with a partner
//      (the write-without-read audit: plan, task, shopping, poll, costs, note).
//   2. Costs: the list, the total and your balance are free; the budget is the only Pro part and sits last.
//   3. One name ("Costs" / "Výdaje"), "Split the bill?" starts on Split with others there and on Not
//      split alone (typing somebody in: e2e/split.cjs), koruna in Czechia,
//      and adding a cost lands on the list with the new row in view.
//   BASE_URL=http://localhost:3000 node e2e/costs.cjs     (SCREENSHOT_DIR keeps EN + CS phone pictures)
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

const EN = { locale: 'en-GB', timezoneId: 'Europe/London' };
const CS = { locale: 'cs-CZ', timezoneId: 'Europe/Prague' };
/** A person past setup, on Free: `people` = names besides you; none and shared:false = only a personal space. */
function state({ people = [], shared = true, currency = 'EUR', expenses = [] }) {
  const now = Date.now();
  const me = { id: 'me', name: 'Alex' };
  return {
    v: 1, profile: { name: 'Alex', onboarded: true, currency },
    spaces: [
      { id: 'p1', name: 'Personal', kind: 'personal', createdAt: now - 9e6, owner: 'me', members: [me] },
      ...(shared ? [{ id: 'h1', name: 'Home', kind: 'couple', createdAt: now - 8e6, owner: 'me', members: [me, ...people.map((name, i) => ({ id: `m${i}`, name }))] }] : []),
    ],
    events: [], availability: [], tasks: [], shopping: [], notes: [], polls: [], expenses, settlements: [], budgets: [], activity: [], meals: [], mealTemplates: [], activeSpaceId: null,
  };
}

async function open(b, opts, st) {
  const ctx = await quiet(b, { ...devices['iPhone 13'], ...opts });
  await ctx.addInitScript((s) => { if (!localStorage.getItem('wcw-data-v1')) localStorage.setItem('wcw-data-v1', s); }, JSON.stringify(st));
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.goto(B + '/app');
  await p.waitForSelector('.nav');
  return p;
}
const saved = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')));
const sheet = (p) => p.getByRole('dialog').filter({ visible: true }).last();
const split = (p) => sheet(p).getByRole('group', { name: 'Split the bill?' });
const chosen = async (p) => (await split(p).getByRole('button', { pressed: true }).innerText()).trim();
async function pick(p, label, add = 'Add') {
  await p.getByRole('navigation').getByRole('button', { name: add, exact: true }).first().click();
  await p.waitForTimeout(450);
  await sheet(p).getByText(label, { exact: true }).click();
  await p.waitForTimeout(450);
}
const shot = async (p, name) => { if (SHOTS) { await p.waitForTimeout(500); await p.screenshot({ path: `${SHOTS}/costs-${name}.png` }); } };

const KINDS = [
  ['Plan', 'Picnic', async (s) => s.getByLabel('What', { exact: true }).fill('Picnic')],
  ['Task', 'Call the vet', async (s) => s.getByLabel('Task', { exact: true }).fill('Call the vet')],
  ['Shopping', 'Limes', async (s) => s.getByLabel('Items').fill('Limes')],
  ['Poll', 'Where to eat?', async (s) => { await s.getByLabel('Question').fill('Where to eat?'); await s.getByLabel('Option 1').fill('Pizza'); await s.getByLabel('Option 2').fill('Ramen'); }],
  ['Costs', 'Groceries', async (s) => { await s.getByLabel('What for').fill('Groceries'); await s.getByLabel('Amount').fill('24'); }],
  ['Note', 'Door code 4512', async (s) => s.getByLabel('Note', { exact: true }).fill('Door code 4512')],
];

(async () => {
  const b = await chromium.launch();

  // ---------- 1. Write, then read, on Free ----------
  const readBack = async ([who, st]) => {
    const p = await open(b, EN, state(st));
    for (const [label, text, fill] of KINDS) {
      await p.goto(B + '/app');
      await p.waitForSelector('.nav');
      await pick(p, label);
      if (label === 'Poll' && st.shared === false) {
        // A poll needs someone to vote: the form says so and writes nothing.
        ok(await sheet(p).locator('button[type=submit]').count() === 0, `${who}: Poll says it needs a shared space, nothing is written`);
        continue;
      }
      await fill(sheet(p));
      await sheet(p).locator('button[type=submit]').click();
      // A cost or a note lands on its own list; the others are on Today already, one tap from View.
      if (label === 'Costs' || label === 'Note') await p.waitForURL(label === 'Costs' ? /tab=money/ : /tab=notes/);
      else await p.locator('.astryx-toast').getByRole('button', { name: 'View' }).click();
      await p.waitForURL(/\/app\/(space|calendar)/);
      await p.locator('main').getByText(text, { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 5000 });
      ok(await p.locator('main a[href^="/app/pro"]').filter({ visible: true }).count() === 0 || label === 'Costs', `${who}: ${label} added and read back, nothing locked in the way`);
    }
    ok(p.errors.length === 0, `${who}: no page errors ${p.errors.join('; ')}`);
    await p.context().close();
  };
  await Promise.all([['with a partner', { people: ['Robin'] }], ['alone in a shared space', {}], ['personal space only', { shared: false }]].map(readBack));

  // ---------- 2. Costs with a partner, Free ----------
  {
    const p = await open(b, EN, state({ people: ['Robin'] }));
    await pick(p, 'Costs');
    ok(await sheet(p).getByRole('heading', { name: 'Add a cost' }).count() === 1, 'the form is called Add a cost');
    ok(await chosen(p) === 'Split', 'two people: “Split the bill?” starts on Split');
    await sheet(p).getByLabel('What for').fill('Dinner');
    await sheet(p).getByLabel('Amount').fill('25,01');
    await shot(p, 'form-en');
    await sheet(p).locator('button[type=submit]').click();
    await p.waitForURL(/tab=money/);
    const list = p.getByRole('list', { name: 'All costs' });
    ok(await list.getByRole('listitem').count() === 1, 'the cost lands on the list');
    // The row is drawn a moment before the page scrolls to it (longer on a slow machine), so give it time to arrive.
    const inView = (x) => x.y > 0 && x.y + x.height < p.viewportSize().height - 84;
    let box = await list.getByText('Dinner').boundingBox();
    for (let i = 0; i < 50 && !inView(box); i++) { await p.waitForTimeout(100); box = await list.getByText('Dinner').boundingBox(); }
    ok(inView(box), `and the new row is on screen above the tab bar (y ${Math.round(box.y)})`);
    ok(await p.locator('.astryx-toast').getByRole('button', { name: 'Undo' }).count() === 1 && await p.locator('.astryx-toast').getByRole('button', { name: 'View' }).count() === 0, 'the toast keeps Undo; View is gone, you are there');
    const sum = p.getByTestId('costs-summary');
    ok(/€25\.01/.test(await sum.innerText()), 'the total is on top');
    ok(/You’re €12\.50 ahead/.test(await sum.innerText()), 'and your balance: half of 25.01, the odd cent stays with one person');
    const e = (await saved(p)).expenses[0];
    ok(e.shares.length === 2 && e.shares.reduce((n, x) => n + x.amountMinor, 0) === 2501, 'the shares add up to the bill to the cent');
    await shot(p, 'list-en');
    // Budget: the one Pro part, after everything that is free.
    const pro = p.locator('main').getByRole('link', { name: 'See Pro' });
    ok(await pro.count() === 1 && (await pro.boundingBox()).y > (await list.boundingBox()).y, 'the Pro budget sits under the free list, never on top of it');

    // Not split: only the payer's, no balance moves.
    await p.getByRole('button', { name: 'Add a cost' }).click();
    await p.waitForTimeout(450);
    await split(p).getByRole('button', { name: 'Not split' }).click();
    ok(await sheet(p).getByRole('group', { name: 'Split equally between' }).count() === 0, 'not split: the questions about splitting go away');
    await sheet(p).getByLabel('What for').fill('My shoes');
    await sheet(p).getByLabel('Amount').fill('60');
    await sheet(p).locator('button[type=submit]').click();
    await list.getByText('My shoes').waitFor();
    const mine = (await saved(p)).expenses.find((x) => x.title === 'My shoes');
    ok(mine.shares.length === 1 && mine.shares[0].memberId === mine.paidBy, 'a cost that is not split belongs to who paid');
    ok(/€85\.01/.test(await sum.innerText()) && /You’re €12\.50 ahead/.test(await sum.innerText()), 'the total grows, the balance does not');
    // Editing it brings the answer back as saved.
    await list.getByText('My shoes').click();
    await p.waitForTimeout(450);
    ok(await chosen(p) === 'Not split', 'editing it, it is still not split');
    await p.keyboard.press('Escape');

    // Today: the cost is there for Free too, and no locked card took its place.
    await p.goto(B + '/app');
    await p.waitForSelector('.today-widget');
    ok(await p.locator('.today-widget[data-widget="budget"]').count() === 0, 'Today: adding a cost on Free does not bring a locked budget card');
    const today = p.locator('.today-widget[data-widget="balances"]');
    ok(await today.getByText('€12.50').count() >= 1 || /12\.50/.test(await today.innerText()), 'Today shows your balance instead');
    await today.getByRole('link').first().click();
    await p.waitForURL(/tab=money/);
    ok(true, 'and it opens the list');
    ok(p.errors.length === 0, 'no page errors ' + p.errors.join('; '));
    await p.context().close();
  }

  // ---------- 3. Alone ----------
  {
    const p = await open(b, EN, state({ shared: false }));
    await pick(p, 'Costs');
    ok(await chosen(p) === 'Not split' && await sheet(p).getByText('Paid by').count() === 0, 'alone: it starts on Not split, and nobody asks who paid');
    await sheet(p).getByLabel('What for').fill('Bus ticket');
    await sheet(p).getByLabel('Amount').fill('3');
    await sheet(p).locator('button[type=submit]').click();
    await p.waitForURL(/tab=money/);
    const sum = await p.getByTestId('costs-summary').innerText();
    ok(/€3/.test(sum) && !/get back|owe|settled|ahead|evens out/i.test(sum), 'alone: the total, and no word about balances');
    ok(await p.getByRole('list', { name: 'All costs' }).getByText('Bus ticket').isVisible(), 'alone: the cost is on the list');
    await p.goto(B + '/app');
    await p.waitForSelector('.today-widget');
    ok(await p.locator('.today-widget[data-widget="balances"]').getByText('€3', { exact: true }).count() === 1, 'alone: Today shows what was spent this month');
    await p.context().close();
  }

  // ---------- 4. Czech: koruna without touching a setting, one name ----------
  {
    // EUR was the old default for anyone who joined from a link; nothing was ever written in it.
    const p = await open(b, CS, state({ people: ['Robin'] }));
    await pick(p, 'Výdaje', 'Přidat');
    ok(await sheet(p).getByRole('heading', { name: 'Přidat výdaj' }).count() === 1, 'cs: the form is Přidat výdaj');
    ok(/CZK/.test(await sheet(p).getByRole('combobox', { name: 'Měna' }).innerText().catch(() => '') || await sheet(p).innerText()), 'cs: the amount starts in Kč');
    await sheet(p).getByLabel('Za co').fill('Večeře');
    await sheet(p).getByLabel('Částka').fill('1 250');
    ok(await sheet(p).getByRole('button', { name: /1\s?250\sKč/ }).count() === 1, 'cs: the button reads the amount back in Kč');
    await shot(p, 'form-cs');
    await sheet(p).locator('button[type=submit]').click();
    await p.waitForURL(/tab=money/);
    ok(/1\s?250\sKč/.test(await p.getByTestId('costs-summary').innerText()), 'cs: total in Kč');
    const st = await saved(p);
    ok(st.expenses[0].currency === 'CZK' && st.expenses[0].totalMinor === 125000 && st.profile.currency === 'CZK', 'cs: saved in CZK, and that is the currency on You');
    ok(!/náklad|útrat/i.test(await p.locator('main').innerText()), 'cs: one word for it, výdaj');
    await shot(p, 'list-cs');
    await p.context().close();
    // Someone in Prague who already writes in euros keeps euros.
    const e = { id: 'x1', spaceId: 'h1', title: 'Rent', paidBy: 'me', currency: 'EUR', totalMinor: 50000, shares: [{ memberId: 'me', amountMinor: 25000 }, { memberId: 'm0', amountMinor: 25000 }], date: '2026-12-01' };
    const q = await open(b, CS, state({ people: ['Robin'], expenses: [e] }));
    await pick(q, 'Výdaje', 'Přidat');
    ok(/EUR/.test(await sheet(q).innerText()) && (await saved(q)).profile.currency === 'EUR', 'cs: a space that already counts in euros stays in euros');
    await q.context().close();
  }

  await b.close();
  console.log('\nALL COSTS CHECKS PASSED');
})().catch((e) => { console.error(e.message || e); process.exit(1); });
