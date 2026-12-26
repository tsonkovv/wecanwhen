import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { rotationById, shiftOn, type ShiftKind } from "../domain/rotation";
import { surfaceOf } from "../domain/posthog";
import { GUIDE_LANGS, GUIDE_WEEKS, GUIDES, guideAlternates, guidePath, guidePaths, tidy, type GuideText } from ".";
import { guideImage } from "./meta";
import { clock, LONG_WEEK, nobodyHomeOn, OPPOSITE_WEEK, sharedOn, SHORT_WEEK, type Day } from "./week";

const MONDAY = "2027-01-04";
const plus = (n: number) => new Date(Date.parse(`${MONDAY}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const kinds = (id: string, days: number): ShiftKind[] => Array.from({ length: days }, (_, i) => shiftOn(rotationById(id)!, MONDAY, plus(i)).kind);
const spans = (d: Day) => sharedOn(d).map((s) => `${clock(s.from)}-${clock(s.to)}`).join(" ");
const wordsOf = (t: GuideText) => JSON.stringify(t);
const guide = (id: string) => GUIDES.find((g) => g.id === id)!;

describe("guides (WCW-240)", () => {
  it("says the same in both languages: same sections, lists and tables", () => {
    const shape = (t: GuideText) => [t.sections.map((s) => s.body.map((b) => ("table" in b ? [b.table.head.length, b.table.rows.map((r) => r.length)] : "p" in b ? "p" : "ul" in b ? ["ul", b.ul.length] : ["ol", b.ol.length]))), t.faq.length, t.weeks?.length];
    for (const g of GUIDES) expect(shape(g.cs)).toEqual(shape(g.en));
  });

  it("fits a search result and reads like a person wrote it", () => {
    for (const g of GUIDES) for (const l of GUIDE_LANGS) {
      const t = g[l];
      expect(`${t.title} · WeCanWhen`.length, t.title).toBeLessThanOrEqual(65);
      expect(t.description.length, t.slug).toBeLessThanOrEqual(165);
      expect(t.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(wordsOf(t)).not.toMatch(/[–—]|\bAI\b/);
      expect(t.own.body, "says whose tool it is").toMatch(/We make WeCanWhen|WeCanWhen děláme my/);
      expect(t.own.body, "the answer comes back by link").toMatch(/sends it back|pošle ho zpátky/);
    }
  });

  it("each page names its twin, and has a picture for link previews", () => {
    expect(guidePaths("en")).toHaveLength(GUIDES.length + 1);
    for (const g of GUIDES) {
      const pair = { en: guidePath(g, "en"), cs: guidePath(g, "cs"), "x-default": guidePath(g, "en") };
      expect(guideAlternates(pair.en)).toEqual(pair);
      expect(guideAlternates(pair.cs)).toEqual(pair);
      expect(surfaceOf(pair.en)).toBe("intent_page");
      expect(surfaceOf(`${pair.cs}.html`)).toBe("intent_page");
      for (const l of GUIDE_LANGS) expect(existsSync(`public${guideImage(g, l)}`), guideImage(g, l)).toBe(true);
    }
    expect(guideAlternates("/t")).toBeUndefined();
  });

  it("nights: the picture has the hours the table names", () => {
    const [week] = GUIDE_WEEKS.nights;
    expect(week.map(spans)).toEqual(["17:30-18:15", "17:30-18:15", "17:30-18:15", "17:30-23:00", "17:30-23:00", "9:00-23:00", "9:00-23:00"]);
  });

  it("nights: four on, four off next to an office week, as the answer says", () => {
    const rota = kinds("4on4off-night", 56);
    const evening = rota.map((k) => k === "off"); // the office is always home by 18:00
    const dayOff = rota.map((k, i) => k === "off" && i % 7 >= 5);
    expect(evening.filter(Boolean).length / 2).toBe(14);
    expect(dayOff.filter(Boolean).length / 2).toBe(4);
    expect(dayOff.filter((d, i) => d && (i ? rota[i - 1] : rota[55]) === "night").length / 2).toBe(1);
    expect(Math.max(...evening.map((e, i) => (e ? 0 : evening.slice(i).concat(evening).indexOf(true))))).toBe(4);
  });

  it("2-2-3: the picture, the table and the counts come from the app’s own rota", () => {
    const rota = kinds("pitman", 14);
    const drawn = [...LONG_WEEK, ...SHORT_WEEK];
    expect(drawn.map((d) => (d.a.length ? "day" : "off"))).toEqual(rota);
    expect(rota.filter((k) => k === "day")).toHaveLength(7);
    // evenings with nobody at work from 18:00 to 22:00, and whole days: a slow day has neither
    expect(drawn.filter((d) => sharedOn(d, { from: 18, to: 22 }).some((s) => s.from === 18 && s.to === 22))).toHaveLength(7);
    expect(drawn.filter((d) => spans(d) === "9:00-23:00")).toHaveLength(2);
    for (const l of GUIDE_LANGS) {
      const rows = guide("two-two-three")[l].sections.flatMap((s) => s.body).flatMap((b) => ("table" in b ? b.table.rows : []));
      expect(rows.flatMap((r) => [r[1]]).concat(rows.map((r) => r[2])).map((c) => (c.startsWith("**") ? "off" : "day"))).toEqual(rota);
    }
    // Friday to Sunday free every second weekend: 26 of 52
    const year = kinds("pitman", 364);
    expect(Array.from({ length: 52 }, (_, w) => [4, 5, 6].every((d) => year[w * 7 + d] === "off")).filter(Boolean)).toHaveLength(26);
    // the opposite crew is off exactly when this one works
    expect(rota.filter((k, i) => k === "off" && rota[(i + 7) % 14] === "off")).toHaveLength(0);
  });

  it("2-2-3: two shifts of leave make seven days in a row, in the two places named", () => {
    const run = (leave: number[]) => {
      const free = kinds("pitman", 42).map((k, i) => k === "off" || leave.includes(i));
      let best = 0, now = 0;
      for (const f of free) best = Math.max(best, (now = f ? now + 1 : 0));
      return best;
    };
    expect(run([])).toBe(3);
    expect(run([14, 15])).toBe(7); // Monday and Tuesday of a long week
    expect(run([9, 10])).toBe(7); // Wednesday and Thursday of a short one
  });

  it("opposite shifts: nobody home from 13:30 to 14:30, no weekday evening, a whole weekend", () => {
    expect(nobodyHomeOn(OPPOSITE_WEEK[0]).map((s) => `${clock(s.from)}-${clock(s.to)}`)).toEqual(["13:30-14:30"]);
    expect(OPPOSITE_WEEK.map(spans)).toEqual(["", "", "", "", "", "9:00-23:00", "9:00-23:00"]);
  });

  it("keeps Czech one-letter words with the next one", () => {
    expect(tidy("jeden z vás a v neděli", "cs")).toBe("jeden z\u00a0vás a\u00a0v\u00a0neděli");
    expect(tidy("a night", "en")).toBe("a night");
  });
});
