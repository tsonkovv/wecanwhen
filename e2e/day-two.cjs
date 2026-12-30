// "Today together" on two signed-in phones (WCW-261), against a LOCAL Supabase stack: what one ticks off lifts the number on
// both, the same thing ticked on both counts once, an Undo takes it back for both; "Did it happen?" is answered once for the
// two of them and either can change it; two phones that were offline end up with the same number.
// Runs from scripts/e2e-sync-local.sh.
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const { createClient } = require('@supabase/supabase-js');
const { BASE_URL: B, SB_URL, SB_KEY, E2E_A, E2E_B, E2E_PASSWORD, SCREENSHOT_DIR: SHOTS } = process.env;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const until = async (fn, what, ms = 20000) => {
  for (const t = Date.now(); Date.now() - t < ms; await new Promise((r) => setTimeout(r, 200))) { try { if (await fn()) return ok(true, `${what} (${Date.now() - t} ms)`); } catch {} }
  throw new Error('FAIL (timeout): ' + what);
};
const must = ({ data, error }) => { if (error) throw error; return data; };
const says = async (el) => (await el.innerText()).replace(/\u2060/g, '').replace(/\u00a0/g, ' ');
const shot = async (p, name) => { if (SHOTS) { require('fs').mkdirSync(SHOTS, { recursive: true }); await p.waitForTimeout(500); await p.screenshot({ path: `${SHOTS}/day-two-${name}.png` }); } };
const H = 3_600_000;

async function login(email) {
  const c = createClient(SB_URL, SB_KEY, { auth: { persistSession: false } });
  return { c, session: must(await c.auth.signInWithPassword({ email, password: E2E_PASSWORD })).session };
}
const card = (p) => p.getByTestId('day-together'), score = (p) => p.getByTestId('score'), sheet = (p) => p.getByTestId('week-sheet');
const points = async (p) => Number(/^\d+/.exec(await score(p).getAttribute('aria-label'))?.[0] ?? 0);

(async () => {
  const [alex, robin] = [await login(E2E_A), await login(E2E_B)];
  const home = must(await alex.c.rpc('create_space', { p_name: 'Two phones', p_kind: 'couple', p_people: ['Robin'] }));
  const people = must(await alex.c.from('space_members').select('id, display_name, user_id').eq('space_id', home));
  const robinM = people.find((m) => m.display_name === 'Robin').id, alexM = people.find((m) => m.user_id).id;
  must(await robin.c.rpc('claim_invitation', { p_token: must(await alex.c.rpc('create_invitation', { p_space: home, p_member: robinM })) }));

  const b = await chromium.launch(), errors = [];
  const phone = async (who) => {
    const ctx = await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB', timezoneId: 'Europe/Prague' });
    await ctx.addInitScript((s) => { if (!localStorage.getItem('wcw-auth')) localStorage.setItem('wcw-auth', s); }, JSON.stringify(who.session));
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(`${B}/app`);
    await p.getByRole('navigation', { name: 'Main' }).waitFor();
    return p;
  };
  const now = Date.now(), today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Prague' }).format(new Date());
  // The plan ended an hour ago. On a Monday just after midnight it began last week: its points are then last week's.
  const start = now - 3 * H, week = (ms) => { const d = new Date(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Prague' }).format(ms)); return Math.floor((d / 864e5 + 3) / 7); };
  const PLAN = week(start) === week(now) ? 30 : 0;
  const row = async (table, r) => must(await alex.c.from(table).insert({ id: crypto.randomUUID(), space_id: home, ...r }).select('id'))[0].id;
  const dinner = await row('events', { title: 'Dinner', starts_at: new Date(start).toISOString(), ends_at: new Date(now - H).toISOString(), all_day: false });
  await row('tasks', { title: 'Vacuum', due_on: today, assignee_id: alexM });
  await row('tasks', { title: 'Bins', due_on: today, assignee_id: robinM });
  await row('tasks', { title: 'Plants', due_on: today });
  const lines = async () => must(await robin.c.from('list_activity').select('list, action, title, item_id, member_id').eq('space_id', home));

  const [A, R] = [await phone(alex), await phone(robin)];
  const tick = (p, title) => card(p).getByRole('checkbox', { name: `Done: ${title}` }).click();
  const both = (n, what, ms) => until(async () => await points(A) === n && await points(R) === n, what, ms);
  try {
    for (const p of [A, R]) await card(p).getByRole('checkbox', { name: 'Done: Vacuum' }).waitFor();
    ok(await points(A) === 0 && await points(R) === 0, 'both begin the week with nothing');
    await tick(A, 'Vacuum');
    await both(1, 'Alex ticks one off: 1 on both phones, without a reload');
    ok(!(await card(R).getByRole('checkbox', { name: 'Done: Vacuum' }).count()), 'and it has left Robin’s list');
    await A.getByRole('button', { name: 'Undo' }).last().click();
    await both(0, 'Undo: gone on both');
    await tick(A, 'Vacuum');
    await both(1, 'ticked again: 1, not 2');

    // The same thing on both at once: one thing done is one point.
    await Promise.all([tick(A, 'Plants'), tick(R, 'Plants')]);
    await R.waitForTimeout(4000);
    await both(2, 'the same task ticked on both phones at once counts once');

    // One answer for the two of them.
    await card(A).getByRole('checkbox', { name: 'It happened: Dinner' }).click();
    await until(async () => await points(A) === 2 + PLAN, 'Alex says that dinner happened');
    await until(async () => await points(R) === 2 + PLAN, 'the same number on Robin’s phone within a minute', 75000);
    const asked = card(R).getByTestId('day-asked');
    const line = (await says(asked)).replace(/\s+/g, ' ');
    ok(/It happened · \S/.test(line) && !(await asked.getByRole('button', { name: 'It didn’t' }).count()), `and Robin isn’t asked again: it says who answered (${line})`);
    await shot(A, 'alex'); await shot(R, 'robin');
    await score(R).click();
    await sheet(R).getByRole('button', { name: 'Change: Dinner' }).click();
    await R.getByRole('menuitem', { name: 'We moved it' }).click();
    await sheet(R).getByRole('button', { name: 'Close' }).click();
    await both(2, 'Robin corrects it to moved: both are back to what was ticked off', 75000);

    // Offline on both, then back.
    await Promise.all([A.context().setOffline(true), R.context().setOffline(true)]);
    await tick(R, 'Bins');
    await score(A).click();
    await sheet(A).getByRole('button', { name: 'Change: Dinner' }).click();
    await A.getByRole('menuitem', { name: 'It happened' }).click();
    await sheet(A).getByRole('button', { name: 'Close' }).click();
    await until(async () => await points(R) === 3 && await points(A) === 2 + PLAN, 'offline, each phone counts what it knows');
    await Promise.all([A.context().setOffline(false), R.context().setOffline(false)]);
    await both(3 + PLAN, 'online again: the same number on both', 90000);
    await Promise.all([A.reload(), R.reload()]);
    await both(3 + PLAN, 'and after a reload');

    const all = await lines(), said = all.filter((l) => l.list === 'plans');
    ok(said.length === 3 && said.every((l) => l.title === 'Plan' && l.item_id === dinner), `in the account: ${said.map((l) => l.action).join(', ')}, never what the plan is called`);
    ok(!errors.length, `no page errors ${errors.join(' | ')}`);
  } catch (e) {
    await shot(A, 'fail-a'); await shot(R, 'fail-b');
    throw e;
  } finally { await b.close(); }
})().catch((e) => { console.error(e.message); process.exit(1); });
