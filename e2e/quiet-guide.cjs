// Other suites test their own screens, so the first-run tour and What's new
// (WCW-034, tested in e2e/guide.cjs) are marked as already seen in their contexts:
// `await quiet(b, opts)` is `await b.newContext(opts)` plus that. It only fills an
// empty slot, so a suite can still set its own guide state.
module.exports.quiet = async (browser, opts) => {
  const ctx = await browser.newContext(opts);
  await ctx.addInitScript(() => {
    try { if (!localStorage.getItem('wcw-guide')) localStorage.setItem('wcw-guide', JSON.stringify({ tourDone: true, seen: '9999.0.0' })); } catch {}
  });
  return ctx;
};
