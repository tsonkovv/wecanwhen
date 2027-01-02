import { describe, expect, it } from "vitest";
import { rotationById } from "./rotation";
import { spanDays } from "./together";
import { SAMPLE_PEOPLE, TEMPLATE_IDS, fold, freeParts, plusDays, sampleOverlap, searchIdeas, startOptions, templateFree, templates } from "./togetherTemplates";
import { TOGETHER_STEPS } from "./togetherSteps";
import { SAMPLE_STEPS } from "./togetherTemplates";

// 2026-12-21 is a Monday.
const MON = "2026-12-21";
const week = spanDays(MON, "week");
/** "M A E ." per day: which parts are free (morning, afternoon, evening; night never). */
const pic = (free: boolean[]) => week.map((_, d) => [0, 1, 2, 3].map((k) => (free[d * 4 + k] ? "MAEN"[k] : ".")).join("")).join(" ");

describe("rota templates on Free Together (WCW-204)", () => {
  it("offers 2-2-3 and 12 h nights first, all real rotas", () => {
    expect(TEMPLATE_IDS.slice(0, 2)).toEqual(["pitman", "4on4off-night"]);
    expect(templates()).toHaveLength(TEMPLATE_IDS.length);
  });

  it("2-2-3 (Pitman): evenings after day shifts, whole days off", () => {
    // cycle DDOODDDOODDOOO from Monday: Mon D, Tue D, Wed O, Thu O, Fri D, Sat D, Sun D
    expect(pic(templateFree(rotationById("pitman")!, MON, week))).toBe("..E. ..E. MAE. MAE. ..E. ..E. ..E.");
  });

  it("2-2-3 started mid-cycle shifts the pattern", () => {
    // started 2 days earlier: Mon is the first off day
    expect(pic(templateFree(rotationById("pitman")!, plusDays(MON, -2), week))).toBe("MAE. MAE. ..E. ..E. ..E. MAE. MAE.");
  });

  it("12 h nights: afternoons before nights, no morning after the last night", () => {
    // NNNNOOOO from Monday: Mon–Thu nights, Fri–Sun off; the day before Monday was off
    expect(pic(templateFree(rotationById("4on4off-night")!, MON, week))).toBe(".A.. .A.. .A.. .A.. .AE. MAE. MAE.");
  });

  it("24 on 48 off: nothing on the shift day, no morning after it", () => {
    expect(pic(templateFree(rotationById("24-48")!, MON, week))).toBe(".... .AE. MAE. .... .AE. MAE. ....");
  });

  it("office hours follow the calendar week, whatever the start", () => {
    const a = templateFree(rotationById("office")!, MON, week);
    expect(templateFree(rotationById("office")!, "2026-12-24", week)).toEqual(a);
    expect(pic(a)).toBe("..E. ..E. ..E. ..E. ..E. MAE. MAE.");
  });

  it("never marks the night part free", () => {
    for (const r of templates()) {
      const f = templateFree(r, MON, spanDays(MON, "fortnight"));
      expect(f.filter((_, i) => i % 4 === 3).some(Boolean)).toBe(false);
    }
  });

  it("fills only the days of the link (fortnight and weekends too)", () => {
    expect(templateFree(rotationById("pitman")!, MON, spanDays(MON, "fortnight"))).toHaveLength(56);
    const we = spanDays(MON, "weekends");
    expect(templateFree(rotationById("pitman")!, MON, we)).toHaveLength(we.length * 4);
  });

  it("start options cover one whole cycle back to the link's first day; weekly rotas need none", () => {
    const s = startOptions(rotationById("pitman")!, MON);
    expect(s).toHaveLength(14);
    expect(s[0]).toBe(MON);
    expect(s[13]).toBe(plusDays(MON, -13));
    expect(startOptions(rotationById("office")!, MON)).toEqual([]);
  });

  it("counts from the day the whole pattern began, not from the latest run of shifts (WCW-258)", () => {
    const r = rotationById("pitman")!; // DDOODDDOODDOOO: three runs of shifts, only the first one starts the pattern
    const works = (i: number) => r.cycle[(i + 14) % 14] === "D";
    const wrong = Array.from({ length: 14 }, (_, i) => i).filter((i) => {
      let run = i;
      while (!works(run)) run--;
      while (works(run - 1)) run--;
      const from = (day: number) => pic(templateFree(r, plusDays(MON, day - i), week)); // today is day i of the pattern
      return from(run) !== from(0);
    });
    expect(wrong).toHaveLength(10); // what the form asked for until 0.7.7: right only on the first four days
  });

  it("free parts after a night never include the morning", () => {
    expect(freeParts("off", "night")).toEqual([1, 2]);
    expect(freeParts("off", "long")).toEqual([1, 2]);
    expect(freeParts("off", "day")).toEqual([0, 1, 2]);
  });
});

describe("sample overlap", () => {
  it("is two fictional rotas with a weekend overlap, labelled as examples", () => {
    const { free, counts } = sampleOverlap(week);
    expect(free).toHaveLength(2);
    for (const p of SAMPLE_PEOPLE) expect(p.label.startsWith("Example")).toBe(true);
    const both = counts.map((n, i) => (n === 2 ? i : -1)).filter((i) => i >= 0);
    // Friday evening, Saturday and Sunday morning → evening
    expect(both).toEqual([4 * 4 + 2, 20, 21, 22, 24, 25, 26]);
  });
});

describe("ideas search", () => {
  const en = (k: string) => k;
  it("needs two letters and puts word starts first", () => {
    expect(searchIdeas("c", en)).toEqual([]);
    expect(searchIdeas("co", en)).toEqual(["Coffee", "Cook together", "Concert", "Video call"].filter((x) => fold(x).includes("co")).slice(0, 4));
    expect(searchIdeas("co", en)[0]).toBe("Coffee");
  });
  it("ignores accents and case, and skips ideas already on the card", () => {
    const cs: Record<string, string> = { Coffee: "Káva", Cinema: "Kino" };
    const shown = (k: string) => cs[k] ?? k;
    expect(searchIdeas("kava", shown)).toEqual(["Káva"]);
    expect(searchIdeas("KI", shown, ["kino"])).toEqual([]);
  });
});

describe("counter steps", () => {
  it("are accepted by the counter", () => {
    for (const s of SAMPLE_STEPS) expect(TOGETHER_STEPS).toContain(s);
  });
});
