import { describe, expect, it } from "vitest";
import cs from "./messages/cs.json";
import pl from "./messages/pl.json";
import uk from "./messages/uk.json";
import bg from "./messages/bg.json";
import { siteKeys } from "./keys";
import { makeT, sitePrice } from "./t";

const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const keys = siteKeys();

describe("website languages", () => {
  it("finds the landing's text", () => {
    expect(keys.length).toBeGreaterThan(100);
    expect(keys).toContain("Create your free account");
  });
  for (const [lang, dict] of Object.entries({ cs, pl, uk, bg }) as [string, Record<string, string>][]) {
    it(`${lang}: every string translated, same placeholders, no leftovers`, () => {
      expect(keys.filter((k) => !dict[k])).toEqual([]);
      expect(keys.filter((k) => dict[k] && holes(dict[k]).join() !== holes(k).join())).toEqual([]);
      expect(Object.keys(dict).filter((k) => !keys.includes(k))).toEqual([]);
    });
  }
  it("fills placeholders and falls back to English", () => {
    expect(makeT({ "Hi {name}": "Ahoj {name}" })("Hi {name}", { name: "Eva" })).toBe("Ahoj Eva");
    expect(makeT({})("Plain")).toBe("Plain");
  });
  it("writes prices the local way", () => {
    expect(sitePrice("en", "EUR", 6.99)).toBe("€6.99");
    expect(sitePrice("cs", "EUR", 6.99)).toBe("6,99\u00a0€");
    expect(sitePrice("cs", "CZK", 1190)).toBe("1\u00a0190\u00a0Kč");
    expect(sitePrice("en", "USD", 59.99)).toBe("$59.99");
  });
});
