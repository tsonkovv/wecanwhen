import { beforeEach, describe, expect, it, vi } from "vitest";

const KEY = "wcw-data-v1";

function fakeStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    keys: () => [...m.keys()],
  };
}

let storage: ReturnType<typeof fakeStorage>;
beforeEach(() => {
  vi.resetModules(); // fresh in-memory state per test
  storage = fakeStorage();
  vi.stubGlobal("localStorage", storage);
});

const profile = { name: "X", onboarded: true, currency: "EUR" };

describe("restore backup (QA-06)", () => {
  it("refuses the QA-06 repro and leaves current data untouched", async () => {
    const { actions, getState } = await import("./store");
    actions.setName("Alex");
    const before = JSON.stringify(getState());
    expect(() => actions.importJSON(JSON.stringify({ v: 1, profile, spaces: [], events: null }))).toThrow(
      /damaged \(events is not a list\).*unchanged/,
    );
    expect(JSON.stringify(getState())).toBe(before);
  });

  it("restores a sound backup, filling lists it doesn't have", async () => {
    const { actions, getState } = await import("./store");
    actions.importJSON(JSON.stringify({ v: 1, profile, spaces: [] }));
    expect(getState().profile.name).toBe("X");
    expect(getState().events).toEqual([]);
  });
});

describe("load damaged on-device data (QA-06)", () => {
  it("keeps the original aside and runs on a repaired copy", async () => {
    const raw = JSON.stringify({ v: 1, profile, spaces: [], events: null, tasks: [{ id: 1 }] });
    storage.setItem(KEY, raw);
    const { getState } = await import("./store");
    const s = getState();
    expect(s.events).toEqual([]);
    expect(s.tasks).toEqual([]);
    expect(s.profile.name).toBe("X");
    const aside = storage.keys().filter((k) => k.startsWith(`${KEY}-unreadable-`));
    expect(aside).toHaveLength(1);
    expect(storage.getItem(aside[0])).toBe(raw);
    expect(JSON.parse(storage.getItem(KEY)!).events).toEqual([]);
  });

  it("leaves sound data alone", async () => {
    const raw = JSON.stringify({ v: 1, profile, spaces: [], events: [], extra: "kept" });
    storage.setItem(KEY, raw);
    const { getState } = await import("./store");
    expect((getState() as unknown as { extra: string }).extra).toBe("kept");
    expect(storage.getItem(KEY)).toBe(raw);
    expect(storage.keys()).toEqual([KEY]);
  });
});
