import { describe, expect, it } from "vitest";
import samples from "./drop.samples.json";
import { fold } from "./dayWords";
import { readDrop, type DropContext } from "./drop";
import { parseAmountMinor } from "./money";

/**
 * Drop it in (WCW-259): 300 lines people might type, 100 each in English, Czech and Polish, written by others than the
 * reader's author. `main`: the 30 of the acceptance list. `more` and `seen`: used to correct the reader. `unseen`: never
 * looked at while it was written, so its score is what a new line can expect. Raising a floor is welcome, lowering it isn't.
 */
type Row = { set: string; lang: string; line: string; kind: string; titles: string[]; date?: string; from?: string; to?: string; amount?: string | number; currency?: string; items?: string[]; options?: string[] };
const rows = samples as Row[];
const TODAY = "2027-01-06"; // a Wednesday
const PEOPLE = [{ id: "p1", name: "Sam" }, { id: "p2", name: "Petr" }, { id: "p3", name: "Ola" }];
const plain = (s: string) => fold(s).replace(/[^\p{L}\d]+/gu, " ").trim();
const same = (a: string[] = [], b: string[] = []) => a.map(plain).sort().join("|") === b.map(plain).sort().join("|");
const read = (line: string, lang = "en") => readDrop(line, { today: TODAY, now: "10:00", lang: lang as DropContext["lang"], people: PEOPLE });

/** What is wrong with the reading of a line; empty when all of it is right. */
function wrong(r: Row): string[] {
  const d = read(r.line, r.lang), out: string[] = [];
  const kind = d.kind === r.kind;
  if (!kind) out.push(`type ${d.kind}, not ${r.kind}`);
  if ((d.date ?? "") !== (r.date ?? "")) out.push(`date ${d.date}, not ${r.date}`);
  if ((d.from ?? "") !== (r.from ?? "") || (r.to && d.to !== r.to)) out.push(`time ${d.from}–${d.to}, not ${r.from}–${r.to}`);
  if (!r.titles.some((t) => plain(t) === plain(d.title)) && !(kind && r.items && same(d.items, r.items))) out.push(`name “${d.title}”`);
  if (r.items && !same(d.items, r.items)) out.push(`items ${d.items}`);
  if (r.amount !== undefined && (d.amount === undefined || parseAmountMinor(d.amount) !== Math.round(Number(r.amount) * 100))) out.push(`amount ${d.amount}`);
  if (r.currency && d.currency && d.currency !== r.currency) out.push(`currency ${d.currency}`);
  const answers = d.answers ?? [];
  if (r.options && !same(answers.map((a) => a.label), r.options) && answers.filter((a) => a.date).length !== r.options.length) out.push(`answers ${answers.map((a) => a.label)}`);
  return out;
}
const score = (list: Row[]) => {
  const bad = list.map((r) => ({ line: `${r.lang}: ${r.line}`, wrong: wrong(r) })).filter((x) => x.wrong.length);
  return { share: 1 - bad.length / list.length, types: list.filter((r) => read(r.line, r.lang).kind === r.kind).length / list.length, bad };
};

describe("Drop it in reads what people type", () => {
  it.each(["en", "cs", "pl"])("%s: every line of the acceptance list is right in full", (lang) => {
    const list = rows.filter((r) => r.set === "main" && r.lang === lang);
    expect(list).toHaveLength(10);
    expect(score(list).bad).toEqual([]);
  });
  it("240 lines in all are at least 95 % right in full", () => {
    const list = rows.filter((r) => r.set !== "unseen");
    expect(list).toHaveLength(240);
    const s = score(list);
    expect(s.share, JSON.stringify(s.bad, null, 1)).toBeGreaterThanOrEqual(0.95);
  });
  it("60 lines it was never corrected on: the type is right in 9 of 10, all of it in 8 of 10", () => {
    const s = score(rows.filter((r) => r.set === "unseen"));
    expect(s.types).toBeGreaterThanOrEqual(0.9);
    expect(s.share).toBeGreaterThanOrEqual(0.8);
  });
  it("the examples the field shows are read as they are meant, in all five languages", () => {
    for (const [lang, [plan, buy, cost]] of Object.entries({
      en: ["Pizza Fri?", "Milk", "Rent 4500"], cs: ["Pizza v pátek?", "Mléko", "Nájem 4500"], pl: ["Pizza w piątek?", "Mleko", "Czynsz 2500"],
      uk: ["Піца 19:00?", "Молоко", "Оренда 4500"], bg: ["Пица 19:00?", "Мляко", "Наем 450"],
    })) {
      expect(read(plan, lang), plan).toMatchObject({ kind: "event" });
      expect(read(buy, lang), buy).toMatchObject({ kind: "shopping" });
      expect(read(cost, lang), cost).toMatchObject({ kind: "expense" });
    }
    // The tip's lines.
    for (const [lang, line, from] of [["en", "Dinner Fri 7pm", "19:00"], ["cs", "Večeře v pátek v 19", "19:00"], ["pl", "Kolacja w piątek o 19", "19:00"], ["uk", "Вечеря 19:00", "19:00"], ["bg", "Вечеря 19:00", "19:00"]])
      expect(read(line, lang), line).toMatchObject({ kind: "event", from });
    for (const [lang, line] of [["en", "cinema or theatre?"], ["cs", "kino nebo divadlo?"], ["pl", "kino czy teatr?"], ["uk", "кіно чи театр?"], ["bg", "кино или театър?"]]) {
      expect(read(line, lang), line).toMatchObject({ kind: "poll" });
      expect(read(line, lang).answers, line).toHaveLength(2);
    }
  });
  it("never throws and always gives a type, whatever is typed", () => {
    for (const line of ["", " ", "?", "???", "123", "0", ",,,", "or", "nebo", "🎂", "a".repeat(300), "1/1/1/1", "24:99", "31.2.", "Fri or", "or Fri?", "5 or 6", "\u202epizza", "<b>x</b>", "€", "-5 €"])
      expect(["event", "task", "shopping", "poll", "expense"], line).toContain(read(line).kind);
  });
});
