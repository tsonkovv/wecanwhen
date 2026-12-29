// Other suites test their own screens, so the first-run tour and What's new
// (WCW-034, tested in e2e/guide.cjs) and tips (WCW-106) are marked as already seen in their contexts:
// `await quiet(b, opts)` is `await b.newContext(opts)` plus that. It only fills an
// empty slot, so a suite can still set its own guide state.
// A suite that marks today's times on /t says `{ early: true }`: its day is then between 5 and 6 in the morning,
// whatever hour it runs at. Times that have passed can't be marked (WCW-247), so by the evening there would be
// fewer of them. Time still runs: only the hour is moved.
// A suite that needs an empty month after this one says `{ day: 10 }`: from the 25th the sample planner reaches into it.
module.exports.quiet = async (browser, opts, { early = false, day = 0 } = {}) => {
  const ctx = await browser.newContext(opts);
  if (early) await ctx.addInitScript(moveClock, (5 - hourIn(opts?.timezoneId)) * 3_600_000);
  if (day) await ctx.addInitScript(moveClock, (day - START.getDate()) * 24 * 3_600_000);
  await ctx.addInitScript(() => {
    try { if (!localStorage.getItem('wcw-guide')) localStorage.setItem('wcw-guide', JSON.stringify({ tourDone: true, seen: '9999.0.0' })); } catch {}
    // Tips for hidden features (WCW-106, tested in e2e/tips.cjs) stay out of the way too.
    // Home Screen card after the aha (WCW-205, tested in e2e/install-aha.cjs) stays out of the way too.
    try { if (!localStorage.getItem('wcw-install')) localStorage.setItem('wcw-install', JSON.stringify({ notNow: 2 })); } catch {}
    try { if (!localStorage.getItem('wcw-tips')) localStorage.setItem('wcw-tips', JSON.stringify({ seen: [], tried: [], lastAt: 0, off: true })); } catch {}
  });
  return ctx;
};

const START = new Date();
const hourIn = (timeZone) => Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone }).format(START));
function moveClock(by) {
  const Real = Date;
  const now = () => Real.now() + by;
  window.Date = new Proxy(Real, {
    construct: (D, args, New) => Reflect.construct(D, args.length ? args : [now()], New),
    apply: () => new Real(now()).toString(),
    get: (D, key) => (key === 'now' ? now : Reflect.get(D, key)),
  });
}

// Suites that check whether words fit start their browser with this: letters in whole-pixel steps, up to 8 %
// wider, as GitHub's machines draw them anyway. A name that fits there fits on every phone (WCW-226).
module.exports.WIDEST = { args: ['--font-render-hinting=full'] };
