// Other suites test their own screens, so the first-run tour and What's new
// (WCW-034, tested in e2e/guide.cjs) and tips (WCW-106) are marked as already seen in their contexts:
// `await quiet(b, opts)` is `await b.newContext(opts)` plus that. It only fills an
// empty slot, so a suite can still set its own guide state.
module.exports.quiet = async (browser, opts) => {
  const ctx = await browser.newContext(opts);
  await ctx.addInitScript(() => {
    try { if (!localStorage.getItem('wcw-guide')) localStorage.setItem('wcw-guide', JSON.stringify({ tourDone: true, seen: '9999.0.0' })); } catch {}
    // Tips for hidden features (WCW-106, tested in e2e/tips.cjs) stay out of the way too.
    // Home Screen card after the aha (WCW-205, tested in e2e/install-aha.cjs) stays out of the way too.
    try { if (!localStorage.getItem('wcw-install')) localStorage.setItem('wcw-install', JSON.stringify({ notNow: 2 })); } catch {}
    try { if (!localStorage.getItem('wcw-tips')) localStorage.setItem('wcw-tips', JSON.stringify({ seen: [], tried: [], lastAt: 0, off: true })); } catch {}
  });
  return ctx;
};

// Suites that check whether words fit start their browser with this: letters in whole-pixel steps, up to 8 %
// wider, as GitHub's machines draw them anyway. A name that fits there fits on every phone (WCW-226).
module.exports.WIDEST = { args: ['--font-render-hinting=full'] };
