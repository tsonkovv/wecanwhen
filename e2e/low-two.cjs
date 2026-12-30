// Low-battery day on two signed-in phones (WCW-260), against a LOCAL Supabase stack: one says yes to a lighter day, the
// other reads why and answers with one tap; until then the plan stays as it is, for both. Undo after the yes puts all of it
// back in the account and asks the other again.
// Runs from scripts/e2e-sync-local.sh.
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const { createClient } = require('@supabase/supabase-js');
const { BASE_URL: B, SB_URL, SB_KEY, E2E_A, E2E_B, E2E_PASSWORD, SCREENSHOT_DIR: SHOTS } = process.env;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const until = async (fn, what, ms = 20000) => {
  for (const t = Date.now(); Date.now() - t < ms; await new Promise((r) => setTimeout(r, 200))) { try { if (await fn()) return ok(true, what); } catch {} }
  throw new Error('FAIL (timeout): ' + what);
};
const must = ({ data, error }) => { if (error) throw error; return data; };
const says = async (el) => (await el.innerText()).replace(/\u2060/g, '').replace(/\u00a0/g, ' ');
const shot = async (p, name) => { if (SHOTS) { require('fs').mkdirSync(SHOTS, { recursive: true }); await p.waitForTimeout(500); await p.screenshot({ path: `${SHOTS}/low-two-${name}.png` }); } };
const H = 3_600_000;

async function login(email) {
  const c = createClient(SB_URL, SB_KEY, { auth: { persistSession: false } });
  return { c, session: must(await c.auth.signInWithPassword({ email, password: E2E_PASSWORD })).session };
}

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
  // Three hours tonight that Alex and Robin have said yes to, and a task of Alex's that can wait.
  const start = Math.ceil((Date.now() + 2 * H) / (15 * 60_000)) * 15 * 60_000, today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Prague' }).format(new Date());
  const row = async (table, r) => must(await alex.c.from(table).insert({ id: crypto.randomUUID(), space_id: home, ...r }).select('id'))[0].id;
  const dinner = await row('events', { title: 'Dinner', starts_at: new Date(start).toISOString(), ends_at: new Date(start + 3 * H).toISOString(), all_day: false });
  for (const [who, m] of [[alex, alexM], [robin, robinM]]) must(await who.c.from('event_responses').upsert({ event_id: dinner, member_id: m, space_id: home, answer: 'going' }));
  const task = await row('tasks', { title: 'Vacuum', due_on: today, assignee_id: alexM });
  const ends = async (who) => +new Date(must(await who.c.from('events').select('ends_at').eq('id', dinner))[0].ends_at);
  const due = async () => must(await robin.c.from('tasks').select('due_on').eq('id', task))[0].due_on;

  const [A, R] = [await phone(alex), await phone(robin)], q = R.getByTestId('asked-card'), low = A.getByTestId('low-card');
  try {
    await A.getByText('Dinner').first().waitFor();
    await A.getByTestId('low-battery').click();
    await low.getByText('A lighter day').waitFor();
    ok(/1 task can wait/.test(await says(low)) && /changes only when Robin says yes/.test(await says(low)), 'one tap: a task and 30 minutes of dinner, if Robin says yes');
    await A.waitForTimeout(1500);
    ok(await ends(robin) === start + 3 * H && await due() === today && !must(await robin.c.from('asks').select('id').eq('space_id', home)).length, 'nothing has changed in the account before the yes');
    const t = Date.now();
    await low.getByRole('button', { name: 'Make it lighter' }).click();
    await q.waitFor({ timeout: 20000 });
    ok(/is taking it easy today and still wants this time together/.test(await says(q)) && /Does the short version work for you\?/.test(await says(q)), `Robin reads why, without a reload (${Date.now() - t} ms after the yes)`);
    await shot(R, 'asked');
    await until(async () => await due() !== today, 'the task has moved in the account');
    ok(await ends(alex) === start + 3 * H, 'dinner hasn’t: it waits for Robin');
    ok(must(await robin.c.from('asks').select('reason').eq('space_id', home))[0].reason === 'low_battery', 'the account holds the reason as one word');
    const t2 = Date.now();
    await q.getByRole('button', { name: 'Yes', exact: true }).click();
    await q.waitFor({ state: 'hidden' });
    const here = Date.now() - t2;
    await until(async () => /Robin: yes/.test(await says(low)), 'Alex sees Robin’s yes');
    console.log(`  timing: ${here} ms on Robin’s phone, ${Date.now() - t2} ms until Alex sees it`);
    await until(async () => await ends(alex) === start + H / 2, 'dinner is 30 minutes for both');
    await shot(A, 'yes');
    await low.getByRole('button', { name: 'Undo' }).click();
    await A.getByTestId('low-battery').waitFor();
    await until(async () => await ends(robin) === start + 3 * H && await due() === today, 'one tap on Undo: dinner and the task are back, in the account too');
    await q.waitFor({ timeout: 20000 });
    ok(/Are you coming\?/.test(await says(q)) && !/taking it easy|low battery/.test(await says(q)), 'and Robin is asked about the whole evening again');
    ok(!errors.length, `no page errors ${errors.join(' | ')}`);
  } catch (e) {
    await shot(A, 'fail-a'); await shot(R, 'fail-b');
    throw e;
  } finally { await b.close(); }
})().catch((e) => { console.error(e.message); process.exit(1); });
