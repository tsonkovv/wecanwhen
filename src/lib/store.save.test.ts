import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Minimal localStorage whose writes can be made to fail (quota exceeded, storage blocked). */
function fakeStorage() {
  const data = new Map<string, string>();
  const ctl = { fail: false };
  const ls = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (ctl.fail) throw new DOMException("quota", "QuotaExceededError");
      data.set(k, v);
    },
    removeItem: (k: string) => void data.delete(k),
  };
  return { ls, data, ctl };
}

describe("saving on this device (QA-07)", () => {
  let fake: ReturnType<typeof fakeStorage>;
  beforeEach(() => {
    vi.resetModules();
    fake = fakeStorage();
    vi.stubGlobal("localStorage", fake.ls);
    vi.stubGlobal("location", { pathname: "/app" });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("reports a failed save instead of swallowing it, and clears once a retry succeeds", async () => {
    const store = await import("./store");
    store.actions.setName("Alex");
    expect(store.saveFailedNow()).toBe(false);

    fake.ctl.fail = true;
    store.actions.setName("Sam");
    expect(store.saveFailedNow()).toBe(true);
    expect(store.getState().profile.name).toBe("Sam"); // the app keeps working from memory
    expect(JSON.parse(fake.data.get("wcw-data-v1")!).profile.name).toBe("Alex");
    expect(store.retrySave()).toBe(false);

    fake.ctl.fail = false;
    expect(store.retrySave()).toBe(true);
    expect(store.saveFailedNow()).toBe(false);
    expect(JSON.parse(fake.data.get("wcw-data-v1")!).profile.name).toBe("Sam");
  });

  it("clears the warning on the next successful save", async () => {
    const store = await import("./store");
    fake.ctl.fail = true;
    store.actions.setName("Sam");
    expect(store.saveFailedNow()).toBe(true);
    fake.ctl.fail = false;
    store.actions.setName("Kim");
    expect(store.saveFailedNow()).toBe(false);
  });

  it("asks the browser for persistent storage only when not already granted", async () => {
    const store = await import("./store");
    const persist = vi.fn(async () => true);
    vi.stubGlobal("navigator", { storage: { persisted: async () => false, persist } });
    expect(await store.requestPersistentStorage()).toBe(true);
    expect(persist).toHaveBeenCalledOnce();

    persist.mockClear();
    vi.stubGlobal("navigator", { storage: { persisted: async () => true, persist } });
    expect(await store.requestPersistentStorage()).toBe(true);
    expect(persist).not.toHaveBeenCalled();

    vi.stubGlobal("navigator", {});
    expect(await store.requestPersistentStorage()).toBe(false);
  });
});
