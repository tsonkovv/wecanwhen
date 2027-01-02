import { describe, expect, it } from "vitest";
import { capital, COMPLETE, LANGUAGES, langFromPhone, translator, type Messages } from "./index";
import { collectKeys, holes, integerCategories, report } from "../../../scripts/i18n-keys.mjs";
import cs from "./messages/cs.json";
import pl from "./messages/pl.json";
import uk from "./messages/uk.json";
import bg from "./messages/bg.json";

const FILES: Record<string, Messages> = { cs, pl, uk, bg };
const keys = collectKeys();

describe("language files (WCW-099)", () => {
  for (const [lang, messages] of Object.entries(FILES)) {
    it(`${lang}: placeholders match the English`, () => {
      for (const [k, v] of Object.entries(messages)) {
        const forms = typeof v === "string" ? [v] : Object.values(v);
        for (const f of forms) expect(holes(f as string), `${lang}: ${k}`).toEqual(holes(k));
      }
    });
    it(`${lang}: plurals have every form whole numbers need`, () => {
      const need = integerCategories(lang);
      for (const k of keys.plurals.keys()) {
        const v = messages[k];
        if (!v) continue;
        expect(typeof v, `${lang}: ${k} is a plural`).toBe("object");
        expect(Object.keys(v).sort(), `${lang}: ${k}`).toEqual(expect.arrayContaining(need));
      }
    });
    it(`${lang}: no leftovers for text the app no longer shows`, () => {
      expect(report(messages, keys).unused).toEqual([]);
    });
    if (COMPLETE.includes(lang as never)) {
      it(`${lang}: complete languages translate every string`, () => {
        expect(report(messages, keys).missing).toEqual([]);
      });
    }
  }
  it("every key is a plain literal", () => {
    expect(keys.templates).toEqual([]);
  });
  it("lists every language that has a file", () => {
    expect(LANGUAGES.map((l) => l.id).sort()).toEqual(["bg", "cs", "en", "pl", "uk"]);
  });
});

describe("translator", () => {
  it("falls back to English and fills placeholders", () => {
    const { tr } = translator("cs");
    expect(tr("Not a key {x}", { x: 1 })).toBe("Not a key 1");
  });
  it("English plurals", () => {
    const { trn } = translator("en");
    expect(trn(1, "{n} person", "{n} people")).toBe("1 person");
    expect(trn(5, "{n} person", "{n} people")).toBe("5 people");
  });
  it("picks the phone's language only when it's complete", () => {
    expect(langFromPhone(["cs-CZ", "en"], ["en"])).toBe("en");
    expect(langFromPhone(["cs-CZ", "en"], ["en", "cs"])).toBe("cs");
    expect(langFromPhone(["de-DE", "pl-PL"], ["en", "pl"])).toBe("pl");
    expect(langFromPhone(["ru-RU"], ["en", "uk"])).toBe("en");
  });
});

describe("capital", () => {
  it("starts a heading with a big letter, whatever the language writes small", () => {
    expect(["prosinec", "грудень", "září", "December", "2026", ""].map(capital)).toEqual(["Prosinec", "Грудень", "Září", "December", "2026", ""]);
  });
});

describe("filling the holes", () => {
  const { tr } = translator("en");
  it("a date that ends in a full stop doesn't get a second one", () => {
    expect(tr("Next time: {date}.", { date: "31. 12." })).toBe("Next time: 31. 12.");
    expect(tr("Done: {title}. Next: {next}. You’re all caught up.", { title: "Boiler", next: "5.05.2027 г." })).toBe("Done: Boiler. Next: 5.05.2027 г. You’re all caught up.");
    expect(tr("Next time: {date}.", { date: "10 May" })).toBe("Next time: 10 May.");
  });
  it("leaves unknown holes and an ellipsis alone", () => {
    expect(tr("Hi {name}.", {})).toBe("Hi {name}.");
    expect(tr("Hi {name}...", { name: "Jr." })).toBe("Hi Jr....");
  });
});
