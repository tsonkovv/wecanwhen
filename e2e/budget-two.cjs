// The budget on two signed-in phones (WCW-227), against a LOCAL Supabase stack: the category of a cost
// and the spend goals reach the other person, either of them can change both, and what one does offline
// joins what the other did meanwhile. Runs from scripts/e2e-sync-local.sh, in a build with Pro on.
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const { createClient } = require('@supabase/supabase-js');
const { BASE_URL: B, SB_URL, SB_KEY, E2E_A, E2E_B, E2E_PASSWORD, E2E_SHOTS } = process.env;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const until = async (fn, what, ms = 20000) => {
  let last;
  for (const t = Date.now(); Date.now() - t < ms; await new Promise((r) => setTimeout(r, 300))) { try { last = await fn(); if (last === true) return ok(true, what); } catch (e) { last = e.message; } }
  throw new Error(`FAIL (timeout): ${what} (${typeof last === 'string' ? last : JSON.stringify(last)})`);
};
const must = ({ data, error }) => { if (error) throw error; return data; };
const text = async (l) => (await l.innerText()).replace(/\s+/g, ' ').trim();
/** True once the element says it, else what it says. Amounts are read without their currency, which follows the time zone. */
const says = async (l, what) => { const now = (await text(l)).replace(/CZK |€/g, ''); return what.test(now) || now; };

async function login(email) {
  const c = createClient(SB_URL, SB_KEY, { auth: { persistSession: false } });
  return { c, session: must(await c.auth.signInWithPassword({ email, password: E2E_PASSWORD })).session };
}

(async () => {
  const [alex, robin] = [await login(E2E_A), await login(E2E_B)];
  const home = must(await alex.c.rpc('create_space', { p_name: 'Budget test', p_kind: 'couple', p_people: ['Robin'] }));
  const robinM = must(await alex.c.from('space_members').select('id').eq('space_id', home).eq('display_name', 'Robin'))[0].id;
  must(await robin.c.rpc('claim_invitation', { p_token: must(await alex.c.rpc('create_invitation', { p_space: home, p_member: robinM })) }));
  const inAccount = async (table, columns) => must(await alex.c.from(table).select(columns).eq('space_id', home));

  const b = await chromium.launch();
  const errors = [];
  const phone = async (who) => {
    const ctx = await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB', timezoneId: 'Europe/Prague' });
    ctx.setDefaultTimeout(15000);
    await ctx.addInitScript((s) => { if (!localStorage.getItem('wcw-auth')) localStorage.setItem('wcw-auth', s); }, JSON.stringify(who.session));
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(`${B}/app`);
    await p.getByRole('navigation', { name: 'Main' }).waitFor();
    await p.goto(`${B}/app/budget?space=${home}`);
    await p.locator('main h1').waitFor();
    return p;
  };
  const [A, R] = await Promise.all([phone(alex), phone(robin)]);
  const lines = (p) => p.getByTestId('budget-lines'), goals = (p) => p.getByTestId('budget-goals');
  const pick = (at, group, name) => at.getByRole('group', { name: group }).getByRole('button', { name, exact: true }).tap();
  try {
    // Alex sets the budget, and what the month has cost already.
    await A.getByRole('button', { name: 'Set a budget' }).tap();
    const plan = A.getByRole('dialog', { name: 'Monthly budget' }), amounts = plan.getByRole('textbox', { name: /Amount/ });
    await amounts.nth(0).fill('1200');
    await amounts.nth(2).fill('400');
    await plan.getByRole('button', { name: 'Save budget' }).tap();
    const spent = A.getByRole('dialog', { name: 'Already spent some of it?' });
    await spent.getByRole('textbox', { name: 'Amount for Groceries' }).fill('60');
    await spent.locator('button[type="submit"]').tap();
    await until(async () => { const [e] = await inAccount('expenses', 'title, category, total_minor, expense_shares(amount_minor)'); return (e?.category === 'groceries' && e.total_minor === 6000 && e.expense_shares.length === 2) || JSON.stringify(e); }, 'a cost goes to the account with its category, shared by both');
    await until(() => says(lines(R), /Groceries 60 \/ 400/), 'the other phone has the budget and the cost on its category, without a reload');

    // Robin adds one the app can't place; Alex puts it where it belongs.
    await R.getByTestId('budget-hero').getByRole('button', { name: 'Add a cost' }).tap();
    const form = R.getByRole('dialog').filter({ has: R.getByRole('textbox', { name: /^What for/ }) }).last();
    await form.getByRole('textbox', { name: /^What for/ }).fill('Marketa 40');
    await form.locator('button[type="submit"]').tap();
    await until(() => says(lines(A), /Other 40/), 'a cost no category knows stands under Other, on both');
    await lines(A).getByRole('button', { name: /^Other:/ }).tap();
    await pick(A.getByRole('dialog', { name: 'Other' }), 'Category for Marketa', 'Groceries');
    await A.keyboard.press('Escape');
    await until(() => says(lines(R), /Groceries 100 \/ 400/), 'sorted by the other person, also though they didn’t pay for it');
    await until(async () => { const xs = await inAccount('expenses', 'title, total_minor, category'); return xs.length === 2 && xs.every((e) => e.category === 'groceries') || JSON.stringify(xs); }, 'the cost itself is still there once, as it was');

    // A goal of one is a goal of both.
    await goals(A).getByRole('button', { name: 'Add a spend goal' }).tap();
    const goal = A.getByRole('dialog', { name: 'New spend goal' });
    await pick(goal, 'Goal for', 'Groceries');
    await goal.getByRole('textbox', { name: /^Stay under/ }).fill('300');
    await goal.getByRole('button', { name: 'Set goal' }).tap();
    await until(() => says(goals(R), /Groceries 100 \/ 300 /), 'a goal reaches the other phone');

    // Robin is on the train and tightens the goal, while Alex adds a cost.
    await R.context().setOffline(true);
    await goals(R).getByRole('button', { name: /^Groceries:/ }).tap();
    await R.getByRole('dialog', { name: 'Groceries' }).getByRole('button', { name: 'Change goal' }).tap();
    const change = R.getByRole('dialog', { name: 'Change the goal' });
    await change.getByRole('textbox', { name: /^Stay under/ }).fill('90');
    await change.getByRole('button', { name: 'Save goal' }).tap();
    await until(() => says(goals(R), /10 over the goal/), 'without a connection a goal changes on this phone');
    await A.getByTestId('budget-hero').getByRole('button', { name: 'Add a cost' }).tap();
    const cost = A.getByRole('dialog').filter({ has: A.getByRole('textbox', { name: /^What for/ }) }).last();
    await cost.getByRole('textbox', { name: /^What for/ }).fill('Lidl 25');
    await cost.locator('button[type="submit"]').tap();
    await until(async () => (await inAccount('expenses', 'id')).length === 3, 'the other one adds a cost meanwhile');
    await R.context().setOffline(false);
    await until(() => says(goals(A), /Groceries 125 \/ 90 35 over the goal/), 'back online, the new goal reaches the other one');
    await until(() => says(goals(R), /Groceries 125 \/ 90 35 over the goal/), 'and the cost comes in: both phones say the same');

    // Robin adds a cost in a category made up with it, without a connection, while Alex plans more for groceries (WCW-267).
    await R.context().setOffline(true);
    await R.getByTestId('budget-hero').getByRole('button', { name: 'Add a cost' }).tap();
    const fresh = R.getByRole('dialog').filter({ has: R.getByRole('textbox', { name: /^What for/ }) }).last();
    await fresh.getByRole('textbox', { name: /^What for/ }).fill('Seeds 15');
    await fresh.getByRole('button', { name: 'New category' }).tap();
    await fresh.getByRole('textbox', { name: 'New category' }).fill('Garden');
    await fresh.locator('button[type="submit"]').tap();
    await until(() => says(lines(R), /Garden 15/), 'without a connection a cost gets its new category on this phone');
    await A.getByRole('button', { name: 'Edit budget' }).tap();
    await A.getByRole('dialog', { name: 'Edit' }).getByRole('button', { name: 'Change the budget' }).tap();
    const more = A.getByRole('dialog', { name: 'Monthly budget' });
    await more.getByRole('textbox', { name: /Amount/ }).nth(2).fill('450');
    await more.getByRole('button', { name: 'Save budget' }).tap();
    await until(async () => { const [x] = await inAccount('space_budgets', 'monthly_minor'); return x.monthly_minor === 165000 || JSON.stringify(x); }, 'the other one plans more for groceries meanwhile');
    await R.context().setOffline(false);
    for (const p of [A, R]) await until(() => says(lines(p), /Groceries 125 \/ 450.*Garden 15/), 'back online, both phones have the new amount and the new category');
    await until(async () => { const [x] = await inAccount('space_budgets', 'monthly_minor, categories'); return (x.monthly_minor === 165000 && x.categories.map((c) => c.name).includes('Garden') && x.categories.find((c) => c.preset === 'groceries').plannedMinor === 45000) || JSON.stringify(x); }, 'and so does the account');

    // Removing it is for both too.
    await goals(R).getByRole('button', { name: /^Groceries:/ }).tap();
    await R.getByRole('dialog', { name: 'Groceries' }).getByRole('button', { name: 'Remove goal' }).tap();
    await until(async () => (await goals(A).getByRole('button', { name: 'Add a spend goal' }).count()) === 1, 'a goal removed on one phone leaves the other');
    const [row] = await inAccount('space_budgets', 'goals, monthly_minor');
    ok(row.goals.length === 0 && row.monthly_minor === 165000, 'and the budget stays');
    ok(!errors.length, `no page errors ${errors.join(' | ')}`);
    console.log('BUDGET ON TWO PHONES PASSED');
  } catch (e) {
    if (E2E_SHOTS) for (const [n, p] of [['alex', A], ['robin', R]]) await p.screenshot({ path: `${E2E_SHOTS}/budget-two-${n}.png`, fullPage: true }).catch(() => {});
    throw e;
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
