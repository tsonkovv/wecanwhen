// Costs without the debt talk on two signed-in phones (WCW-217), against a LOCAL Supabase stack:
// a plan's cost and a treat reach the other person, their thanks comes back, the balances agree,
// and taking thanks back reaches the payer too. A bill split with somebody who isn't in the space yet
// is there for them once they join (WCW-244). Runs from scripts/e2e-sync-local.sh, after sync.cjs.
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const { createClient } = require('@supabase/supabase-js');
const { BASE_URL: B, SB_URL, SB_KEY, E2E_A, E2E_B, E2E_PASSWORD } = process.env;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const until = async (fn, what, ms = 20000) => {
  for (const t = Date.now(); Date.now() - t < ms; await new Promise((r) => setTimeout(r, 300))) { try { if (await fn()) return ok(true, what); } catch {} }
  throw new Error('FAIL (timeout): ' + what);
};
const must = ({ data, error }) => { if (error) throw error; return data; };
const H = 3_600_000;
const sheet = (p) => p.getByRole('dialog').filter({ visible: true }).last();

async function login(email) {
  const c = createClient(SB_URL, SB_KEY, { auth: { persistSession: false } });
  return { c, session: must(await c.auth.signInWithPassword({ email, password: E2E_PASSWORD })).session };
}

(async () => {
  const [alex, robin] = [await login(E2E_A), await login(E2E_B)];
  // Alex, Robin (own account) and Sam (a name) share a space with a plan that ended an hour ago.
  const home = must(await alex.c.rpc('create_space', { p_name: 'Costs test', p_kind: 'couple', p_people: ['Robin', 'Sam'] }));
  const people = must(await alex.c.from('space_members').select('id, display_name').eq('space_id', home));
  const robinM = people.find((m) => m.display_name === 'Robin').id;
  must(await robin.c.rpc('claim_invitation', { p_token: must(await alex.c.rpc('create_invitation', { p_space: home, p_member: robinM })) }));
  must(await alex.c.from('events').insert({ space_id: home, title: 'Ramen night', starts_at: new Date(Date.now() - 3 * H).toISOString(), ends_at: new Date(Date.now() - H).toISOString() }));

  const b = await chromium.launch();
  const errors = [];
  const phone = async (who) => {
    const ctx = await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB', timezoneId: 'Europe/Prague' });
    await ctx.addInitScript((s) => { if (!localStorage.getItem('wcw-auth')) localStorage.setItem('wcw-auth', s); }, JSON.stringify(who.session));
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(`${B}/app`);
    await p.getByRole('navigation', { name: 'Main' }).waitFor();
    return p;
  };
  const [A, R] = [await phone(alex), await phone(robin)];
  try {
    const costs = `${B}/app/space?id=${home}&tab=money`;
    await A.goto(costs);
    await A.getByTestId('plan-cost').getByRole('button', { name: 'Add what it cost' }).click();
    await sheet(A).getByLabel('What did it come to?').fill('900');
    await sheet(A).getByRole('button', { name: 'I covered it' }).click();
    const row = async (title) => must(await alex.c.from('expenses').select('id, treat, event_id, expense_shares(amount_minor)').eq('space_id', home).eq('title', title))[0];
    await until(async () => { const e = await row('Ramen night'); return e && !e.treat && e.event_id && e.expense_shares.length === 3; }, 'the plan’s cost is in the account, tied to its plan and split');

    await R.getByTestId('thanks-card').getByText('covered “Ramen night”').waitFor({ timeout: 20000 });
    ok(!/\d{3}/.test(await R.getByTestId('thanks-card').innerText()), 'the other phone gets a thank-you card, without an amount and without a reload');
    await R.getByTestId('thanks-card').getByRole('button', { name: 'Say thanks' }).click();
    await until(async () => /Thanks from Robin/.test(await A.locator('main').innerText()), 'the thanks shows on the payer’s phone');

    await A.getByRole('button', { name: 'Add a cost', exact: true }).first().click();
    await sheet(A).getByLabel('What for').fill('Tea');
    await sheet(A).getByLabel('Amount').fill('120');
    await sheet(A).getByRole('group', { name: 'Split the bill?' }).getByRole('button', { name: 'My treat' }).click();
    await sheet(A).locator('button[type=submit]').click();
    await until(async () => { const e = await row('Tea'); return e?.treat && e.expense_shares.length === 1; }, 'the treat is saved as a treat, all of it the payer’s');

    await R.goto(costs);
    await until(async () => /’s treat/.test(await R.locator('main').innerText()) && /Tea/.test(await R.locator('main').innerText()), 'the other phone sees it as a treat');
    ok(/300/.test(await R.getByTestId('costs-summary').innerText()) && /600/.test(await A.getByTestId('costs-summary').innerText()), 'both balances agree, and the treat is in neither');

    const mine = must(await robin.c.from('expense_thanks').select('expense_id').eq('space_id', home));
    ok(mine.length === 1, 'one thanks in the account');
    await R.getByRole('button', { name: 'More for Ramen night' }).click();
    await R.getByText('Take thanks back').filter({ visible: true }).first().click();
    await until(async () => !/Thanks from Robin/.test(await A.locator('main').innerText()), 'taking it back reaches the payer');

    // Alex alone in a second space splits a bill with somebody who isn't in it yet (WCW-244). Robin comes in with the cost, and finds it after joining.
    const trip = must(await alex.c.rpc('create_space', { p_name: 'Trip test', p_kind: 'couple', p_people: [] }));
    const openTrip = async (p) => {
      await p.goto(`${B}/app/spaces`);
      await p.locator('main').getByText('Trip test').first().waitFor(); // it is on this phone now
      await p.goto(`${B}/app/space?id=${trip}&tab=money`);
    };
    await openTrip(A);
    await A.getByRole('button', { name: 'Split a bill', exact: true }).click();
    await sheet(A).getByLabel('What for').fill('Cabin');
    await sheet(A).getByLabel('Amount').fill('800');
    await sheet(A).getByRole('group', { name: 'Who with?' }).getByRole('textbox').fill('Robin');
    await sheet(A).locator('button[type=submit]').click();
    const typed = async () => must(await alex.c.from('space_members').select('id, user_id').eq('space_id', trip).eq('display_name', 'Robin'))[0];
    await until(async () => {
      const who = await typed(), [cost] = must(await alex.c.from('expenses').select('expense_shares(member_id, amount_minor)').eq('space_id', trip).eq('title', 'Cabin'));
      return who && !who.user_id && cost.expense_shares.length === 2 && cost.expense_shares.some((x) => x.member_id === who.id && x.amount_minor === 40000);
    }, 'somebody typed into a cost reaches the account with it, as a person who hasn’t joined');
    must(await robin.c.rpc('claim_invitation', { p_token: must(await alex.c.rpc('create_invitation', { p_space: trip, p_member: (await typed()).id })) }));
    await openTrip(R);
    await until(async () => /Cabin/.test(await R.locator('main').innerText()) && /400/.test(await R.getByTestId('costs-summary').innerText()), 'invited later, they find the cost and their part of it');
    ok(!errors.length, `no page errors ${errors.join(' | ')}`);
    console.log('COSTS ON TWO PHONES PASSED');
  } catch (e) {
    if (process.env.E2E_SHOTS) for (const [n, p] of [['alex', A], ['robin', R]]) await p.screenshot({ path: `${process.env.E2E_SHOTS}/costs-two-${n}.png`, fullPage: true }).catch(() => {});
    throw e;
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
