// Service worker notifications (WCW-059): public/sw.js shows what the server
// sent and only ever opens pages inside the app.
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

function worker() {
  const handlers = {};
  const shown = [];
  const opened = [];
  const self = {
    addEventListener: (t, fn) => { handlers[t] = fn; },
    registration: { showNotification: async (title, opts) => { shown.push({ title, ...opts }); } },
    location: { origin: "https://wecanwhen.app" },
    clients: { matchAll: async () => [], openWindow: async (u) => { opened.push(u); } },
  };
  runInNewContext(readFileSync("public/sw.js", "utf8"), { self, caches: {}, fetch: () => {}, URL, Response, Request, Set, Promise });
  const fire = async (type, event) => {
    let p;
    handlers[type]({ ...event, waitUntil: (x) => { p = x; } });
    await p;
  };
  return { fire, shown, opened };
}
const push = (data) => ({ data: { json: () => data, text: () => JSON.stringify(data) } });

describe("sw.js notifications", () => {
  it("shows the server's words with the app's icon", async () => {
    const w = worker();
    await w.fire("push", push({ title: "Dinner", body: "Starts at 19:00 · Flat", url: "/app/calendar", tag: "wcw-plan_soon" }));
    expect(w.shown[0]).toMatchObject({ title: "Dinner", body: "Starts at 19:00 · Flat", tag: "wcw-plan_soon", icon: "/icons/icon-192.png", vibrate: [60, 40, 60], data: { url: "/app/calendar" } });
  });
  it("never links outside the app", async () => {
    const w = worker();
    await w.fire("push", push({ title: "x", url: "https://evil.example/" }));
    await w.fire("push", push({ title: "y", url: "/app//evil.example" }));
    expect(w.shown.map((s) => s.data.url)).toEqual(["/app", "/app"]);
  });
  it("opens the app at the right page on tap", async () => {
    const w = worker();
    let closed = false;
    await w.fire("notificationclick", { notification: { close: () => { closed = true; }, data: { url: "/app/space?id=1&tab=polls" } } });
    expect(closed).toBe(true);
    expect(w.opened).toEqual(["https://wecanwhen.app/app/space?id=1&tab=polls"]);
  });
  it("copes with an empty push", async () => {
    const w = worker();
    await w.fire("push", { data: null });
    expect(w.shown[0].title).toBe("WeCanWhen");
  });
  it("one kind gets a one-tap Turn these off; a mix gets none (WCW-203)", async () => {
    const w = worker();
    await w.fire("push", push({ title: "New poll", url: "/app/spaces?wcwn=polls", types: ["polls"] }));
    await w.fire("push", push({ title: "2 updates", url: "/app?wcwn=polls,plans", types: ["polls", "plans"] }));
    await w.fire("push", push({ title: "x", types: ["<script>"] }));
    expect(w.shown[0].actions).toEqual([{ action: "mute", title: "Turn these off" }]);
    expect(w.shown[0].data).toEqual({ url: "/app/spaces?wcwn=polls", types: ["polls"] });
    expect(w.shown[1].actions).toEqual([]);
    expect(w.shown[2].actions).toEqual([]);
    expect(w.shown[2].data.types).toEqual([]);
  });
  it("Turn these off opens Notifications with that kind, without counting an open", async () => {
    const w = worker();
    await w.fire("notificationclick", { action: "mute", notification: { close: () => {}, data: { url: "/app/spaces?wcwn=polls", types: ["polls"] } } });
    await w.fire("notificationclick", { action: "mute", notification: { close: () => {}, data: { url: "/app", types: ["evil"] } } });
    expect(w.opened).toEqual(["https://wecanwhen.app/app/notifications?mute=polls", "https://wecanwhen.app/app"]);
  });
});
