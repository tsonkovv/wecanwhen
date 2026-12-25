// WCW-231: a page that came fresh from the network after a release already is the new version, and asks
// the worker of that version to take over. It says yes only when no other window is open: that one may
// still run the older version, and a takeover would load it again under somebody's hands.
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

function worker(windows) {
  const handlers = {}, asked = [];
  let skipped = 0;
  const self = {
    addEventListener: (type, fn) => { handlers[type] = fn; },
    skipWaiting: async () => { skipped++; },
    clients: { matchAll: async (o) => { asked.push(o); if (windows instanceof Error) throw windows; return windows; } },
    location: { origin: "https://wecanwhen.app" },
  };
  runInNewContext(readFileSync("public/sw.js", "utf8"), { self, caches: {}, fetch: async () => {}, URL, Response, Set, Promise });
  /** Sends a message the way a page does; resolves to what the worker answered. */
  const tell = async (type) => {
    const answers = [], work = [];
    handlers.message({ data: { type }, ports: [{ postMessage: (a) => answers.push(a) }], waitUntil: (p) => work.push(p) });
    await Promise.all(work);
    return answers;
  };
  return { tell, asked, skips: () => skipped };
}
const win = (url) => ({ type: "window", url });

describe("sw.js: a page that is new already asks it to take over", () => {
  it("takes over when that page is the only window", async () => {
    const w = worker([win("https://wecanwhen.app/app")]);
    expect(await w.tell("TAKE_OVER")).toEqual([true]);
    expect(w.skips()).toBe(1);
    // Every window counts, also one that this version doesn't run yet.
    expect(w.asked).toEqual([{ type: "window", includeUncontrolled: true }]);
  });

  it("stays put when another window is open, and says so", async () => {
    const w = worker([win("https://wecanwhen.app/app"), win("https://wecanwhen.app/app/calendar")]);
    expect(await w.tell("TAKE_OVER")).toEqual([false]);
    expect(w.skips()).toBe(0);
  });

  it("stays put when it can't tell", async () => {
    const w = worker(new Error("no"));
    expect(await w.tell("TAKE_OVER")).toEqual([false]);
    expect(w.skips()).toBe(0);
  });

  it("a tap on Update takes over whatever else is open", async () => {
    const w = worker([win("https://wecanwhen.app/app"), win("https://wecanwhen.app/")]);
    await w.tell("SKIP_WAITING");
    expect(w.skips()).toBe(1);
  });
});
