// usage: node render.cjs <video> <lang> <dur> <out.mp4> [--frames t1,t2,...]
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path');
(async () => {
  const [video, lang, durS, out, flag, list] = process.argv.slice(2);
  const dur = Number(durS), fps = 30;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  await page.goto('file://' + path.join(__dirname, 'ad.html') + '?lang=' + lang);
  await page.evaluate(v => window.build(v), video);
  await page.evaluate(() => document.fonts.ready);
  // A missing picture stops the render instead of leaving a blank phone.
  await page.evaluate(() => Promise.all([...document.images].map(i => i.decode())));
  await page.waitForTimeout(400);
  if (flag === '--frames') {
    for (const t of list.split(',').map(Number)) {
      await page.evaluate(t => window.update(t), t);
      await page.screenshot({ path: `${out}-${t}.png` });
    }
    await browser.close(); return;
  }
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-i', '-',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  const n = Math.round(dur * fps);
  for (let i = 0; i < n; i++) {
    await page.evaluate(t => window.update(t), i / fps);
    const buf = await page.screenshot({ type: 'jpeg', quality: 95 });
    if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
  }
  ff.stdin.end();
  await new Promise(r => ff.on('close', r));
  await browser.close();
})();
