// Photo of the day (WCW-064) on Today: share a photo (resized, EXIF/GPS gone),
// heart someone else's, report one, delete your own, see earlier days, and the
// account export carries your photo files. Run against a build made with
// NEXT_PUBLIC_SUPABASE_URL=https://e2e-test.supabase.co and any publishable key
// (like e2e/privacy.cjs). Supabase is intercepted with fictional data.
// SHOTS=dir keeps screenshots (light and dark) for review.
const { chromium, devices } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3100';
const SB = 'https://e2e-test.supabase.co';
const SHOTS = process.env.SHOTS;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const until = async (fn, what, ms = 15000) => {
  const t = Date.now();
  for (;;) {
    try { if (await fn()) return; } catch {}
    if (Date.now() - t > ms) throw new Error('FAIL (timeout): ' + what);
    await new Promise((r) => setTimeout(r, 200));
  }
};

const U = '00000000-0000-4000-8000-000000000001'; // Pat (signed in)
const J = '00000000-0000-4000-8000-000000000002'; // Jamie
const R = '00000000-0000-4000-8000-000000000003'; // Robin
const FLAT = '00000000-0000-4000-8000-0000000000a1';
const PERS = '00000000-0000-4000-8000-0000000000a2';
const M_ME = '00000000-0000-4000-8000-0000000000b1';
const M_J = '00000000-0000-4000-8000-0000000000b2';
const M_R = '00000000-0000-4000-8000-0000000000b4';
const M_ME_P = '00000000-0000-4000-8000-0000000000b3';
const P_J = '00000000-0000-4000-8000-0000000000c1';
const P_R = '00000000-0000-4000-8000-0000000000c2';
const P_OLD = '00000000-0000-4000-8000-0000000000c3';
const P_WEEK = '00000000-0000-4000-8000-0000000000c4';

// Fictional photos made here: a big JPEG carrying EXIF with GPS, and three small prints.
function makeImages(dir) {
  execFileSync('python3', ['-I', '-c', `
import sys, io
from PIL import Image, ImageDraw
d = sys.argv[1]
img = Image.new('RGB', (4000, 3000), (214, 196, 170))
dr = ImageDraw.Draw(img)
dr.ellipse((1300, 700, 2700, 2300), fill=(60, 52, 48))
dr.rectangle((0, 2400, 4000, 3000), fill=(150, 120, 90))
ex = Image.Exif()
ex[0x010F] = 'FictionalCam'
ex[0x8825] = {1: 'N', 2: (50.0, 5.0, 0.0), 3: 'E', 4: (14.0, 25.0, 0.0)}
img.save(d + '/big.jpg', 'JPEG', quality=92, exif=ex.tobytes())
for name, bg, fg in [('j', (236, 214, 190), (120, 80, 50)), ('r', (190, 214, 226), (40, 70, 90)), ('o', (220, 226, 200), (90, 110, 60))]:
    im = Image.new('RGB', (900, 900), bg)
    ImageDraw.Draw(im).ellipse((220, 260, 680, 720), fill=fg)
    im.save(d + '/' + name + '.jpg', 'JPEG', quality=85)
`, dir]);
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wcw-photos-'));
  makeImages(dir);
  const img = (n) => fs.readFileSync(path.join(dir, n + '.jpg'));
  const today = new Date();
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const yest = new Date(today.getTime() - 2 * 86400000);
  const week = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 7, 12);
  const stamp = (h) => new Date(Date.now() - h * 3600000).toISOString();
  const expires = new Date(Date.now() + 29 * 86400000).toISOString();

  const b = await chromium.launch();
  const ctx = await quiet(b, { ...devices['iPhone 13'], acceptDownloads: true });
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const user = { id: U, aud: 'authenticated', role: 'authenticated', email: 'pat@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-12-01T10:00:00Z' };
  const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: U, role: 'authenticated', exp, email: user.email })}.sig`;
  const session = { access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r1', user };
  await ctx.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('wcw-auth', s); } }, JSON.stringify(session));

  // Fictional server state.
  let photos = [
    { id: P_J, space_id: FLAT, member_id: M_J, posted_by: J, day: iso(today), caption: 'Window seat, again', width: 900, height: 900, created_at: stamp(3), expires_at: expires, hidden_at: null },
    { id: P_R, space_id: FLAT, member_id: M_R, posted_by: R, day: iso(today), caption: null, width: 900, height: 900, created_at: stamp(2), expires_at: expires, hidden_at: null },
    { id: P_OLD, space_id: FLAT, member_id: M_J, posted_by: J, day: iso(yest), caption: 'Sunday walk', width: 900, height: 900, created_at: stamp(50), expires_at: expires, hidden_at: null },
    { id: P_WEEK, space_id: FLAT, member_id: M_J, posted_by: J, day: iso(week), caption: 'Pancakes', width: 900, height: 900, created_at: stamp(170), expires_at: expires, hidden_at: null },
  ];
  let hearts = [{ photo_id: P_J, member_id: M_R }];
  const reports = [];
  const files = { [`${FLAT}/${P_J}.jpg`]: img('j'), [`${FLAT}/${P_R}.jpg`]: img('r'), [`${FLAT}/${P_OLD}.jpg`]: img('o'), [`${FLAT}/${P_WEEK}.jpg`]: img('o') };
  const uploads = [];
  let slow = 0;
  const removed = [];
  const rows = () => ({
    profiles: { id: U, display_name: 'Pat', currency: 'EUR' },
    spaces: [
      { id: FLAT, name: 'Flat', kind: 'friends', owner_id: U, created_at: '2026-12-01T10:00:00Z' },
      { id: PERS, name: 'Personal', kind: 'personal', owner_id: U, created_at: '2026-12-01T10:00:00Z' },
    ],
    space_members: [
      { id: M_ME, space_id: FLAT, user_id: U, display_name: 'Pat', role: 'owner' },
      { id: M_J, space_id: FLAT, user_id: J, display_name: 'Jamie', role: 'member' },
      { id: M_R, space_id: FLAT, user_id: R, display_name: 'Robin', role: 'member' },
      { id: M_ME_P, space_id: PERS, user_id: U, display_name: 'Pat', role: 'owner' },
    ],
  });
  const cors = { 'access-control-allow-origin': '*' };
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: body === undefined ? '' : JSON.stringify(body) });
  const eqOf = (url, k) => (url.searchParams.get(k) || '').replace(/^eq\./, '');

  await ctx.route(`${SB}/**`, async (route) => {
    const r = route.request();
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    const url = new URL(r.url());
    const p = url.pathname;
    if (p.startsWith('/auth/v1/')) {
      if (p.endsWith('/user')) return json(route, user);
      return json(route, {}, 404);
    }
    if (p === '/storage/v1/object/sign/day-photos' && r.method() === 'POST') {
      const body = JSON.parse(r.postData() || '{}');
      return json(route, (body.paths || []).map((x) => ({ path: x, signedURL: `/object/sign/day-photos/${x}?token=t`, error: null })));
    }
    const get = r.method() === 'GET' && p.match(/^\/storage\/v1\/object\/(?:sign\/|authenticated\/|public\/)?day-photos\/(.+)$/);
    if (get) {
      const f = files[decodeURIComponent(get[1])];
      return f ? route.fulfill({ status: 200, contentType: 'image/jpeg', headers: cors, body: f }) : json(route, { message: 'not found' }, 404);
    }
    if (p.startsWith('/storage/v1/object/day-photos/') && r.method() === 'POST') {
      const name = decodeURIComponent(p.replace('/storage/v1/object/day-photos/', ''));
      // supabase-js sends a Blob as multipart form data: keep just the file part.
      let buf = r.postDataBuffer();
      let type = r.headers()['content-type'] || '';
      const bm = type.match(/boundary=(.+)$/);
      if (bm) {
        const parts = buf.toString('latin1').split('--' + bm[1]);
        const file = parts.find((x) => /filename=/.test(x)) || '';
        type = (file.match(/Content-Type: ([^\r\n]+)/i) || [])[1] || '';
        buf = Buffer.from(file.slice(file.indexOf('\r\n\r\n') + 4, file.lastIndexOf('\r\n')), 'latin1');
      }
      files[name] = buf;
      if (slow) await new Promise((r) => setTimeout(r, slow));
      uploads.push({ name, buf, type });
      return json(route, { Key: `day-photos/${name}` });
    }
    if (p === '/storage/v1/object/day-photos' && r.method() === 'DELETE') {
      const body = JSON.parse(r.postData() || '{}');
      for (const x of body.prefixes || []) { removed.push(x); delete files[x]; }
      return json(route, (body.prefixes || []).map((name) => ({ name })));
    }
    if (p.startsWith('/rest/v1/rpc/')) {
      const fn = p.split('/').pop();
      if (fn === 'export_my_data') return json(route, { format: 'wecanwhen-export', version: 1, account: { id: U, email: user.email } });
      if (fn === 'export_my_photos') return json(route, { day_photos: photos.filter((x) => x.posted_by === U), day_photo_hearts: [], day_photo_reports: reports });
      return json(route, { message: 'unknown rpc' }, 404);
    }
    if (p.startsWith('/rest/v1/')) {
      const table = p.split('/').pop();
      const m = r.method();
      if (table === 'day_photos') {
        if (m === 'GET') return json(route, photos);
        if (m === 'POST') {
          const body = JSON.parse(r.postData() || '{}');
          if (photos.some((x) => x.member_id === body.member_id && x.day === body.day)) return json(route, { code: '23505', message: 'duplicate key value' }, 409);
          const row = { id: '00000000-0000-4000-8000-0000000000d1', posted_by: U, created_at: new Date().toISOString(), expires_at: expires, hidden_at: null, ...body };
          photos.push(row);
          return json(route, { id: row.id });
        }
        if (m === 'DELETE') {
          const id = eqOf(url, 'id');
          const had = photos.filter((x) => x.id === id);
          photos = photos.filter((x) => x.id !== id);
          return json(route, had.map((x) => ({ id: x.id })));
        }
      }
      if (table === 'day_photo_hearts') {
        if (m === 'GET') return json(route, hearts);
        if (m === 'POST') { hearts.push(JSON.parse(r.postData() || '{}')); return json(route, null, 201); }
        if (m === 'DELETE') { hearts = hearts.filter((h) => !(h.photo_id === eqOf(url, 'photo_id') && h.member_id === eqOf(url, 'member_id'))); return json(route, null, 204); }
      }
      if (table === 'day_photo_reports' && m === 'POST') {
        const body = JSON.parse(r.postData() || '{}');
        reports.push(body);
        photos = photos.filter((x) => x.id !== body.photo_id); // hidden for the reporter
        return json(route, null, 201);
      }
      if (m !== 'GET') return json(route, []);
      const data = rows()[table];
      if (table === 'profiles') return json(route, (r.headers()['accept'] || '').includes('vnd.pgrst.object') ? data : [data]);
      return json(route, data ?? []);
    }
    if (p.startsWith('/realtime/')) return route.abort();
    return json(route, {}, 404);
  });

  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(B + '/app', { waitUntil: 'networkidle' });
  const section = page.locator('section[aria-labelledby=photo-h]');
  await until(async () => (await section.count()) === 1, 'photo of the day section on Today');
  const strip = section.getByRole('region', { name: /Today’s photos/ });
  await until(async () => (await strip.locator('img').count()) === 2, 'today shows Jamie’s and Robin’s photos');
  ok(true, 'Today shows today’s photos from the space');
  ok(await strip.getByRole('button', { name: /Jamie: Window seat, again, 1 heart/ }).count() === 1, 'tile names the poster, caption and hearts');
  if (SHOTS) { await section.evaluate((el) => el.scrollIntoView({ block: 'start' })); await page.screenshot({ path: path.join(SHOTS, 'photos-today.png') }); }

  ok(await section.getByRole('button', { name: /Add yours/ }).count() === 1, 'Add yours is offered before sharing today');

  // 1. Share a photo: resized to 1280 px, EXIF/GPS gone, path = space/photo.jpg
  await page.locator('[data-testid=day-photo-file]').setInputFiles(path.join(dir, 'big.jpg'));
  const sheet = page.getByRole('dialog', { name: /Share today’s photo/ });
  await until(async () => (await sheet.count()) === 1, 'share sheet opens with the picked photo');
  await sheet.getByLabel(/A few words/).fill('Morning, from the windowsill');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'photos-share.png') });
  // Sent with the phone sideways and less motion, then turned upright while it waits (WCW-255).
  const upright = page.viewportSize();
  await page.setViewportSize({ width: 760, height: 390 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForTimeout(400);
  await sheet.getByLabel(/A few words/).fill('Morning, from the windowsill!'); // drawn again at this width
  await sheet.getByLabel(/A few words/).fill('Morning, from the windowsill');
  slow = 1500;
  await sheet.getByRole('button', { name: /Share with Flat/ }).click();
  await page.setViewportSize(upright);
  await page.waitForTimeout(400);
  const waits = await sheet.locator('.done-mark[data-state=busy]').evaluate((e) => {
    const b = e.closest('button').getBoundingClientRect(), room = e.closest('.done-wrap').parentElement.getBoundingClientRect();
    return { moves: e.getAnimations({ subtree: true }).length, fits: b.left >= room.left - 1 && b.right <= room.right + 1 };
  });
  ok(waits.fits, 'turned upright while it waits, the button fits the sheet');
  ok(waits.moves === 0, 'with less motion the waiting ring stands still');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await sheet.getByRole('button', { name: 'Shared', exact: true }).waitFor({ timeout: 8000 });
  ok(true, 'the button itself says Shared before the sheet leaves');
  await until(async () => uploads.length === 1, 'photo uploaded');
  const up = uploads[0];
  ok(up.name === `${FLAT}/00000000-0000-4000-8000-0000000000d1.jpg` && /image\/jpeg/.test(up.type), 'file goes to <space>/<photo>.jpg as JPEG');
  ok(up.buf.length <= 512 * 1024, `file fits the 512 KB cap (${Math.round(up.buf.length / 1024)} KB)`);
  ok(!up.buf.includes(Buffer.from('Exif')) && !up.buf.includes(Buffer.from('FictionalCam')), 'EXIF (camera, GPS) removed before upload');
  const dims = execFileSync('python3', ['-I', '-c', 'import sys,io;from PIL import Image;im=Image.open(io.BytesIO(sys.stdin.buffer.read()));print(im.size[0],im.size[1])'], { input: up.buf }).toString().trim();
  ok(dims === '1280 960', `resized on the device to 1280×960 (got ${dims})`);
  await until(async () => (await strip.locator('img').count()) === 3, 'own photo appears in the strip');
  ok(await section.getByRole('button', { name: /Add yours/ }).count() === 0, 'one photo a day: Add yours is gone after sharing');

  // 2. Open Jamie's photo full screen (Lightbox), then heart it with one tap on the print
  // It grows out of its print and is drawn back into it (WCW-255): noted as it happens.
  await page.evaluate(() => {
    window.__photo = [];
    const was = Element.prototype.animate;
    Element.prototype.animate = function (k, o) { if (o?.id === 'grow') window.__photo.push('grow'); return was.call(this, k, o); };
    new MutationObserver((all) => all.forEach((m) => { for (const e of m.addedNodes) if (e.className === 'genie') window.__photo.push('away'); for (const e of m.removedNodes) if (e.className === 'genie') window.__photo.push('back'); })).observe(document.documentElement, { childList: true, subtree: true });
  });
  await strip.getByRole('button', { name: /^Jamie/ }).click();
  const lb = page.getByRole('dialog').filter({ has: page.locator('img[alt^="Jamie"]') });
  await until(async () => (await lb.count()) === 1, 'photo opens full screen');
  ok(await lb.getByText(/Jamie · Flat · .* · Window seat, again/).count() >= 1, 'full screen caption names poster, space, time and caption');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'photos-view.png') });
  await page.keyboard.press('Escape');
  await until(async () => (await lb.count()) === 0, 'full screen view closes');
  await until(async () => (await page.evaluate(() => window.__photo.join(' '))) === 'grow away back', 'the photo comes out of its print and goes back into it');
  const small = strip.locator('img[alt^="Jamie"], img').first();
  ok(await small.evaluate((e) => getComputedStyle(e).visibility) === 'visible', 'the photo comes out of its print, goes back into it, and the print is there again');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await strip.getByRole('button', { name: /^Jamie/ }).click();
  await until(async () => (await lb.count()) === 1, 'photo opens with less motion');
  await page.keyboard.press('Escape');
  await until(async () => (await lb.count()) === 0, 'and closes');
  ok((await page.evaluate(() => window.__photo.length)) === 3, 'with less motion it is simply there, and simply gone');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await strip.getByRole('button', { name: /Heart Jamie’s photo/ }).click();
  await until(async () => hearts.some((h) => h.photo_id === P_J && h.member_id === M_ME), 'heart saved as Pat');
  await until(async () => (await strip.getByRole('button', { name: /Take back your heart for Jamie’s photo/ }).count()) === 1, 'heart shows as given');
  ok(true, 'one tap on the print hearts it');

  // 3. Report Robin's photo from its menu: hidden for Pat
  await until(async () => (await page.locator('.astryx-toast').count()) === 0, 'toasts gone', 12000);
  await strip.getByRole('button', { name: /More for Robin’s photo/ }).click();
  await page.getByRole('menuitem', { name: /Report/ }).click();
  const rv = page.getByRole('dialog', { name: /Report photo/ });
  await until(async () => (await rv.count()) === 1, 'report sheet opens');
  await rv.getByRole('button', { name: /rather not see it/ }).click();
  await until(async () => reports.length === 1 && reports[0].reason === 'unwanted', 'report sent with its reason');
  await until(async () => (await strip.getByRole('button', { name: /^Robin/ }).count()) === 0, 'reported photo hidden for Pat');
  ok(true, 'reporting hides the photo for the reporter');

  // 4. This day last week (WCW-161), then earlier days
  const wk = page.getByTestId('dp-week-ago');
  await until(async () => (await wk.count()) === 1 && (await wk.locator('img').count()) === 1, 'last week\'s photo comes back on the same weekday');
  ok(await wk.getByText('This day last week').isVisible(), 'titled This day last week');
  await section.getByRole('button', { name: /^Earlier$/ }).click();
  const roll = page.getByRole('dialog', { name: /Earlier photos/ });
  await until(async () => (await roll.locator('img').count()) >= 1, 'earlier days list yesterday-but-one');
  ok(true, 'earlier days show older photos');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'photos-earlier.png') });
  // Last week's photo is on the page and in this sheet: it goes back into the one that was tapped (WCW-255).
  const again = await wk.locator('img').first().getAttribute('src');
  await page.evaluate(() => {
    window.__into = [];
    new MutationObserver((all) => all.forEach((m) => { for (const e of m.addedNodes) if (e.className === 'genie') window.__into.push({ inSheet: [...document.images].filter((i) => i.style.visibility === 'hidden').map((i) => !!i.closest('dialog[open]')), size: [e.offsetWidth - innerWidth, e.offsetHeight - innerHeight] }); })).observe(document.documentElement, { childList: true, subtree: true });
  });
  await roll.locator(`img[src="${again}"]`).first().click();
  await page.locator('dialog.astryx-lightbox[open]').waitFor();
  await page.waitForTimeout(400);
  await page.keyboard.press('Escape');
  await until(async () => (await page.evaluate(() => window.__into.length)) === 1, 'closed, it is on its way back');
  ok((await page.evaluate(() => JSON.stringify(window.__into[0]))) === '{"inSheet":[true],"size":[0,0]}', 'opened from Earlier it goes back into the small one in the sheet, drawn at the size of the window');
  await until(async () => (await page.locator('.genie').count()) === 0, 'and is there');
  // Safari 16 has no popovers: a picture on its way would pass behind the sheet, so there it just closes.
  await page.evaluate(() => { window.__pop = HTMLElement.prototype.showPopover; delete HTMLElement.prototype.showPopover; });
  await roll.locator(`img[src="${again}"]`).first().click();
  await page.locator('dialog.astryx-lightbox[open]').waitFor();
  await page.waitForTimeout(400);
  await page.keyboard.press('Escape');
  await page.locator('dialog.astryx-lightbox[open]').waitFor({ state: 'detached' }).catch(() => undefined);
  ok((await page.evaluate(() => { HTMLElement.prototype.showPopover = window.__pop; return window.__into.length; })) === 1 && await roll.locator(`img[src="${again}"]`).first().evaluate((e) => getComputedStyle(e).visibility) === 'visible', 'in an older Safari it simply closes over the sheet');
  await page.keyboard.press('Escape');
  await until(async () => (await roll.count()) === 0, 'earlier sheet closes');

  // 5. Account export carries the photo files
  await page.goto(B + '/app/you', { waitUntil: 'networkidle' });
  await until(async () => (await page.getByRole('button', { name: /Download account data/ }).count()) > 0, 'account data section');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Download account data/ }).click()]);
  const exported = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  ok(exported.day_photos?.length === 1 && exported.day_photo_files?.[0]?.data_url?.startsWith('data:image/jpeg;base64,'), 'export includes own photo rows and files');
  ok(exported.day_photo_reports?.length === 1, 'export includes own reports');

  // 6. Delete own photo: file and row
  await page.goto(B + '/app', { waitUntil: 'networkidle' });
  await until(async () => (await strip.getByRole('button', { name: /^You/ }).count()) === 1, 'own photo on Today');
  await strip.getByRole('button', { name: /More for your photo/ }).click();
  await page.getByRole('menuitem', { name: /^Delete$/ }).click();
  await page.locator('[role=alertdialog] button:has-text("Delete photo")').click();
  await until(async () => removed.length === 1 && !photos.some((x) => x.posted_by === U), 'own file and row deleted');
  await until(async () => (await section.getByRole('button', { name: /Add yours/ }).count()) === 1, 'Add yours is back after deleting');
  ok(true, 'deleting own photo removes file and row and allows another today');

  if (SHOTS) {
    await page.emulateMedia({ colorScheme: 'dark' });
    await strip.getByRole('button', { name: /Heart Jamie|Take back your heart for Jamie/ }).count();
    await section.evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await page.screenshot({ path: path.join(SHOTS, 'photos-today-dark.png') });
  }
  ok(errors.length === 0, 'no page errors: ' + JSON.stringify(errors));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
