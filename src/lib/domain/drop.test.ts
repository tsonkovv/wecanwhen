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
  }, 30_000); // 240 readings go over the usual 5 s on a busy machine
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

/**
 * What readers with fresh eyes typed and got wrong (WCW-259). On Wednesday 13 January, so that a weekday can still come this
 * week. Each line stands for a way of saying it, not for itself.
 */
describe("Drop it in: ways of saying it that went wrong once", () => {
  const on = (line: string, lang = "cs", today = "2027-01-13") => readDrop(line, { today, now: "10:00", lang: lang as DropContext["lang"], people: [...PEOPLE, { id: "p4", name: "Ania" }] });
  it("příští, przyszły: that day of next week, not the nearest one", () => {
    expect(on("příští pátek kino")).toMatchObject({ kind: "event", date: "2027-01-22", title: "Kino" });
    expect(on("w przyszły piątek kino", "pl")).toMatchObject({ kind: "event", date: "2027-01-22", title: "Kino" });
    expect(on("příští středu doktor", "cs", "2027-01-11").date).toBe("2027-01-20");
    expect(on("наступної п'ятниці кіно", "uk").date).toBe("2027-01-22");
    expect(on("next friday cinema", "en").date).toBe("2027-01-15");
    expect(on("tento pátek kino").date).toBe("2027-01-15");
  });
  it.each([["zaplatit nájem do 15", "cs", "2027-01-15"], ["zapłacić czynsz do 10", "pl", "2027-02-10"], ["zaplatit elektřinu do 20", "cs", "2027-01-20"], ["oddać książki do 20", "pl", "2027-01-20"], ["vrátit knížky do 20", "cs", "2027-01-20"], ["zaplacic za prad do 20", "pl", "2027-01-20"]])(
    "%s: a day to be done by, never an amount", (line, lang, date) => {
      const d = on(line, lang);
      expect(d).toMatchObject({ kind: "task", date });
      expect(d.amount).toBeUndefined();
    });
  it("an amount and a day to be done by", () => {
    expect(on("zaplatit školku 3200 do 15")).toMatchObject({ kind: "expense", amount: "3200", date: "2027-01-15", title: "Školku" });
    expect(on("práce od 8 do 15").date).not.toBe("2027-01-15");
  });
  it.each([
    ["hory od pátku do neděle?", "cs", "2027-01-15", "2027-01-17", "Hory"], ["góry od piątku do niedzieli?", "pl", "2027-01-15", "2027-01-17", "Góry"],
    ["hory pátek až neděle", "cs", "2027-01-15", "2027-01-17", "Hory"], ["dovolená od 1. do 14. července", "cs", "2027-07-01", "2027-07-14", "Dovolená"],
    ["chata od 22. do 24. ledna", "cs", "2027-01-22", "2027-01-24", "Chata"], ["urlop od 5.07 do 12.07", "pl", "2027-07-05", "2027-07-12", "Urlop"],
    ["wyjazd 22-24.01", "pl", "2027-01-22", "2027-01-24", "Wyjazd"], ["wyjazd 22.01-24.01", "pl", "2027-01-22", "2027-01-24", "Wyjazd"],
    ["chata 22.-24.1", "cs", "2027-01-22", "2027-01-24", "Chata"], ["chata 22.1.-24.1.", "cs", "2027-01-22", "2027-01-24", "Chata"],
    ["cabin from Fri to Sun", "en", "2027-01-15", "2027-01-17", "Cabin"], ["holiday 28 June to 3 July", "en", "2027-06-28", "2027-07-03", "Holiday"],
  ])("%s: the first and the last day", (line, lang, date, until, title) => {
    expect(on(line, lang)).toMatchObject({ kind: "event", date, until, title });
  });
  it("hours with a dash stay hours", () => {
    expect(on("schůzka v pátek 15-17")).toMatchObject({ date: "2027-01-15", from: "15:00", to: "17:00" });
    expect(on("trening w sobotę 15-17.30", "pl")).toMatchObject({ date: "2027-01-16", from: "15:00", to: "17:30" });
  });
  it.each([["máš čas v pátek?", "cs"], ["masz czas w sobotę?", "pl"], ["můžeš v pátek?", "cs"], ["możesz w piątek?", "pl"], ["hodí se ti pátek?", "cs"], ["pasuje ci piątek?", "pl"], ["are you free Friday?", "en"]])(
    "%s: yes or no answers it", (line, lang) => {
      const d = on(line, lang);
      expect(d).toMatchObject({ kind: "poll", yesNo: true });
      expect(plain(d.title)).toBe(plain(line));
    });
  it("asking for a job to be done is still the job", () => {
    expect(on("můžeš vynést koš?")).toMatchObject({ kind: "task", title: "Vynést koš" });
    expect(on("możesz odebrać Zosię w piątek?", "pl")).toMatchObject({ kind: "task", date: "2027-01-15" });
  });
  it.each([["jutro o 7 rano pociąg do Krakowa", "Pociąg do Krakowa", "07:00"], ["o 8 wieczorem kino", "Kino", "20:00"], ["kolacja jutro o 8 wieczorem u Ani", "Kolacja u Ani", "20:00"]])(
    "%s: the little word goes with the hour", (line, title, from) => expect(on(line, "pl")).toMatchObject({ title, from }));
  it.each([["v sobotu do Prahy", "cs", "Do Prahy"], ["w weekend do babci", "pl", "Do babci"], ["do kina v pátek?", "cs", "Do kina"], ["v pondělí do práce", "cs", "Do práce"]])(
    "%s: the name keeps its little word", (line, lang, title) => expect(on(line, lang).title).toBe(title));
  it("a shop is where, not what", () => {
    expect(on("nákup v Lidlu v sobotu")).toMatchObject({ kind: "task", title: "Nákup v Lidlu", date: "2027-01-16" });
    expect(on("utratila jsem 860 v lidlu")).toMatchObject({ kind: "expense", title: "V lidlu", amount: "860" });
  });
  it.each([["pizza 68 zł płacił Petr", "pl", "Pizza", "p2"], ["večeře 780 platila Ania", "cs", "Večeře", "p4"], ["zakupy 120 zapłaciła Ania", "pl", "Zakupy", "p4"], ["vecere za 1 350 platil Petr", "cs", "Vecere", "p2"], ["pizza 20 paid by Sam", "en", "Pizza", "p1"]])(
    "%s: who paid isn't part of the name", (line, lang, title, who) => expect(on(line, lang)).toMatchObject({ kind: "expense", title, who }));
  it.each([["pasta tonight 8pm", "en", "20:00"], ["steak saturday at 7", "en", "19:00"], ["roast chicken sunday 1pm", "en", "13:00"], ["těstoviny dnes v 19", "cs", "19:00"], ["špagety v pátek 18:30", "cs", "18:30"], ["makaron dziś o 20", "pl", "20:00"], ["pierogi w niedzielę o 14", "pl", "14:00"]])(
    "%s: a dish with an hour is a meal, and the hour isn't lost", (line, lang, from) => expect(on(line, lang)).toMatchObject({ kind: "event", sure: true, from }));
  it.each([["pasta", "en"], ["pasta Fri", "en"], ["buy pasta tonight 8pm", "en"], ["pasta, milk tonight 8pm", "en"], ["milk 8pm", "en"], ["steak 12.50 Fri", "en"], ["get chicken 5pm", "en"], ["chicken breast tomorrow 9:00", "en"], ["pasta 500g 18:00", "en"], ["pasta by 6pm", "en"], ["pasta before 6pm", "en"], ["chicken 6 pcs 5pm", "en"], ["chicken stock 5pm", "en"], ["pasta sauce 17:00", "en"], ["kuře do 17:00", "cs"], ["těstoviny 500 g v 18", "cs"], ["makaron do 18", "pl"], ["pasta na zuby v 19", "cs"], ["koupit těstoviny v 19", "cs"], ["makaron", "pl"],
    ["chicken by friday 5pm", "en"], ["pasta by tomorrow 6pm", "en"], ["kuře do pátku 18:00", "cs"], ["těstoviny do soboty 12:00", "cs"], ["kurczak do piątku 17:00", "pl"], ["kurczak do dziś 18:00", "pl"],
    ["chicken, pasta, tortillas 5pm", "en"], ["losos, těstoviny 17:00", "cs"], ["kurczak i makaron 17:00", "pl"], ["chicken sunday 9am", "en"], ["kuře zítra v 9:00", "cs"], ["kurczak jutro 9:00", "pl"]])(
    "%s: without one, or said so, it is still shopping", (line, lang) => expect(on(line, lang).kind).toBe("shopping"));
  it.each([["pizza tonight at 8", "en", "20:00"], ["sushi tonight at 9", "en", "21:00"], ["call mum tonight at 8", "en", "20:00"], ["bins tonight at 9", "en", "21:00"], ["flight tonight at 9", "en", "21:00"], ["pizza Fri evening at 9", "en", "21:00"],
    ["pizza dnes večer v 8", "cs", "20:00"], ["pizza dziś wieczorem o 8", "pl", "20:00"], ["pizza tonight at 11am", "en", "11:00"], ["call tonight at 08", "en", "08:00"], ["breakfast after tonight at 8", "en", "08:00"], ["pizza Fri at 8", "en", "08:00"]])(
    "%s: eight in the evening is 20:00", (line, lang, from) => expect(on(line, lang).from).toBe(from));
  it("from eight to eleven tonight is the evening, both ends", () => expect(on("party tonight 8-11")).toMatchObject({ from: "20:00", to: "23:00" }));
  it("a dish tonight at eight is a meal", () => expect(on("pasta tonight at 8")).toMatchObject({ kind: "event", title: "Pasta", from: "20:00" }));
  it("things to buy for a day are a list, also with a drink among them", () => {
    expect(on("voda, chipsy, víno na pátek")).toMatchObject({ kind: "shopping", items: ["Voda", "Chipsy", "Víno"] });
    expect(on("piwo i chipsy na sobotę", "pl")).toMatchObject({ kind: "shopping", items: ["Piwo", "Chipsy"] });
    expect(on("pizza a pivo v pátek")).toMatchObject({ kind: "event", date: "2027-01-15" });
  });
  it.each([["za týden v pátek kino", "cs", "2027-01-22", "Kino"], ["za tydzień w piątek kino", "pl", "2027-01-22", "Kino"], ["za 14 dní svatba Katky", "cs", "2027-01-27", "Svatba Katky"], ["za dwa tygodnie wesele Kasi", "pl", "2027-01-27", "Wesele Kasi"], ["za tydzień dentysta", "pl", "2027-01-20", "Dentysta"], ["через тиждень стоматолог", "uk", "2027-01-20", "Стоматолог"], ["след 3 дни зъболекар", "bg", "2027-01-16", "Зъболекар"], ["dentist in 2 weeks", "en", "2027-01-27", "Dentist"]])(
    "%s: counted from today", (line, lang, date, title) => expect(on(line, lang)).toMatchObject({ kind: "event", date, title }));
  it.each([["večeře 5. nebo 6. března?", "cs", ["2027-03-05", "2027-03-06"], "Večeře"], ["divadlo 14. nebo 21. února?", "cs", ["2027-02-14", "2027-02-21"], "Divadlo"], ["teatr 14 czy 21 lutego?", "pl", ["2027-02-14", "2027-02-21"], "Teatr"], ["theatre 14 or 21 February?", "en", ["2027-02-14", "2027-02-21"], "Theatre"]])(
    "%s: the month is said once", (line, lang, dates, title) => {
      const d = on(line, lang as string);
      expect(d).toMatchObject({ kind: "poll", title });
      expect(d.answers?.map((a) => a.date)).toEqual(dates);
    });
  it.each([["koupíš mléko?", "cs", "Mléko"], ["kupisz po drodze chleb?", "pl", "Chleb"], ["vezmeš cestou mléko?", "cs", "Mléko"], ["купиш хліб?", "uk", "Хліб"]])(
    "%s: what to buy, without the question", (line, lang, item) => expect(on(line, lang)).toMatchObject({ kind: "shopping", items: [item] }));
  it.each([["dinner 7:30 friday", "19:30"], ["cinema tonight 7:45", "19:45"], ["drinks sat 8:30", "20:30"], ["pick up kids at 3:30", "15:30"], ["yoga 6:30 fri", "18:30"], ["dentist mon 9:15", "09:15"], ["flight 6:45 fri", "06:45"], ["breakfast 7:30 sat", "07:30"], ["dinner 7:30-9:30 fri", "19:30"], ["dinner 07:30 fri", "07:30"], ["train 5:50am fri", "05:50"], ["party 11:30 sat", "23:30"], ["lunch 12:30 sat", "12:30"]])(
    "%s: minutes don't turn an evening into a morning", (line, from) => expect(on(line, "en").from).toBe(from));
  it("a clock of 24 hours is read as it stands, but a dinner is never at half past seven in the morning", () => {
    expect(on("vlak 6:45 v pátek").from).toBe("06:45");
    expect(on("večeře v pátek v 7:30").from).toBe("19:30");
    expect(on("kolacja 7:30 w piątek", "pl").from).toBe("19:30");
  });
  it.each([
    ["ski trip 3rd-7th feb", "2027-02-03", "2027-02-07", "Ski trip"], ["parents coming over 24th-26th", "2027-01-24", "2027-01-26", "Parents coming over"],
    ["berlin 12th to 15th march", "2027-03-12", "2027-03-15", "Berlin"], ["trip march 3-7", "2027-03-03", "2027-03-07", "Trip"], ["trip jan 24-26", "2027-01-24", "2027-01-26", "Trip"],
  ])("%s: both days of an English range", (line, date, until, title) => expect(on(line, "en")).toMatchObject({ kind: "event", date, until, title }));
  it.each([["gig in march", "en", "2027-03-01", 31, "Gig"], ["bbq in june?", "en", "2027-06-01", 30, "Bbq"], ["hory v únoru", "cs", "2027-02-01", 28, "Hory"], ["wesele w czerwcu", "pl", "2027-06-01", 30, "Wesele"], ["lednu zdar kino", "cs", undefined, undefined, "Lednu zdar kino"]])(
    "%s: some day of that month", (line, lang, date, within, title) => {
      const d = on(line as string, lang as string);
      expect([d.date, d.within, d.title]).toEqual([date, within, title]);
    });
  it("what a third round of never-seen lines got wrong", () => {
    expect(on("take parcel back to post office tomoz", "en")).toMatchObject({ kind: "task", date: "2027-01-14", title: "Take parcel back to post office" });
    expect(on("need more coffee", "en")).toMatchObject({ kind: "shopping", items: ["Coffee"] });
    expect(on("došel toaleťák a jar", "cs")).toMatchObject({ kind: "shopping", items: ["Toaleťák", "Jar"] });
    expect(on("barva do loznice - zelena / modra / bila", "cs")).toMatchObject({ kind: "poll", title: "Barva do loznice", answers: [{ label: "Zelena" }, { label: "Modra" }, { label: "Bila" }] });
  });
  it("the month it already is starts today", () => expect(on("cinema in january", "en")).toMatchObject({ date: "2027-01-13", within: 19 }));
  it.each([["renew passport before March", "2027-02-28", "Renew passport"], ["renew car insurance before 14 feb", "2027-02-14", "Renew car insurance"]])(
    "%s: the last day for it", (line, date, title) => expect(on(line, "en")).toMatchObject({ kind: "task", date, title }));
  it.each([["who's up for bowling saturday night?", "Bowling"], ["who's in for pizza friday?", "Pizza"], ["who's coming to dinner friday?", "Dinner"], ["who fancies the cinema sat?", "The cinema"], ["anyone up for drinks tonight?", "Drinks"], ["fancy a coffee tomorrow?", "Coffee"]])(
    "%s: an invitation is a plan", (line, title) => {
      const d = on(line, "en");
      expect(d).toMatchObject({ kind: "event", title });
      expect(d.date).toBeDefined();
    });
  it("kdo jde, kto idzie", () => {
    expect(on("kdo jde v pátek na pivo?")).toMatchObject({ kind: "event", title: "Na pivo", date: "2027-01-15" });
    expect(on("kto ma ochotę na kino w sobotę?", "pl")).toMatchObject({ kind: "event", title: "Kino", date: "2027-01-16" });
    expect(on("who's picking up Leo?", "en")).toMatchObject({ kind: "poll" });
  });
  it.each([["electricity bill due 15th", "2027-01-15", "Electricity bill"], ["rent due 1st", "2027-02-01", "Rent"], ["essay due friday", "2027-01-15", "Essay"], ["library books due 12 feb", "2027-02-12", "Library books"], ["council tax due on the 1st", "2027-02-01", "Council tax"]])(
    "%s: something to be done by then", (line, date, title) => expect(on(line, "en")).toMatchObject({ kind: "task", date, title }));
  it("little words people type fast", () => {
    expect(on("milk n bread", "en")).toMatchObject({ kind: "shopping", items: ["Milk", "Bread"] });
    expect(on("eggs n bread n milk", "en")).toMatchObject({ kind: "shopping", items: ["Eggs", "Bread", "Milk"] });
    expect(on("need dish soap n sponges", "en").items).toEqual(["Dish soap", "Sponges"]);
    expect(on("movie night friday 8ish", "en")).toMatchObject({ kind: "event", title: "Movie night", from: "20:00" });
    expect(on("split airbnb 230 eur", "en")).toMatchObject({ kind: "expense", title: "Airbnb", amount: "230", currency: "EUR" });
  });
  it.each([
    ["bowling saturday night", "Bowling", "2027-01-16", { from: "19:00", to: "21:00" }], ["friday night pizza", "Pizza", "2027-01-15", { from: "19:00", to: "21:00" }], ["sat morning run", "Run", "2027-01-16", { from: "09:00", to: "11:00" }],
    ["brunch sun morning", "Brunch", "2027-01-17", { from: "11:00" }], ["tomorrow night drinks", "Drinks", "2027-01-14", { from: "20:00" }], ["coffee on Sunday afternoon", "Coffee", "2027-01-17", { from: "15:00", to: "17:00" }],
  ])("%s: the part of the day goes with its day", (line, title, date, usual) => {
    const d = on(line, "en");
    expect([d.title, d.date, d.from]).toEqual([title, date, undefined]);
    expect(d.usual?.from).toBe(usual.from);
  });
  it("party saturday night 9", () => expect(on("party saturday night 9", "en")).toMatchObject({ kind: "event", title: "Party", date: "2027-01-16", from: "21:00" }));
  it("a movie night is not a night", () => expect(on("friday game night", "en")).toMatchObject({ title: "Game night", date: "2027-01-15" }));
  it.each([
    ["quiz night thurs half 7", "Quiz night", "19:30", undefined], ["dinner fri half past seven", "Dinner", "19:30", undefined], ["dentist mon quarter to 9", "Dentist", "08:45", undefined], ["parents evening 21st 6pm", "Parents evening", "18:00", undefined],
    ["kids party sat 2-4", "Kids party", "14:00", "16:00"], ["football sun 10-12", "Football", "10:00", "12:00"], ["shall we do brunch sunday at 11?", "Brunch", "11:00", undefined], ["drinks friday 8pm anyone?", "Drinks", "20:00", undefined], ["want to go for a walk tmrw at 4pm?", "Walk", "16:00", undefined], ["let's have dinner fri 7", "Dinner", "19:00", undefined],
  ])("%s: hours and names people type", (line, title, from, to) => {
    const d = on(line, "en");
    expect([d.kind, d.title, d.from, d.to]).toEqual(["event", title, from, to]);
  });
  it("a day of a birthday without its dot is still a day, and a present is something to buy", () => {
    for (const [line, lang, title] of [["mum birthday 12", "en", "Mum birthday"], ["narozeniny mámy 12", "cs", "Narozeniny mámy"], ["urodziny mamy 12", "pl", "Urodziny mamy"]]) expect(on(line, lang)).toMatchObject({ kind: "event", title, date: "2027-02-12", allDay: true });
    expect(on("birthday present for mum", "en")).toMatchObject({ kind: "shopping", items: ["Birthday present for mum"] });
    expect(on("Sam 40th birthday 20 feb", "en")).toMatchObject({ kind: "event", date: "2027-02-20" });
  });
  it("another type can still have what this one took out", () => {
    expect(on("pay rent 4500", "en").plain).toMatchObject({ title: "Pay rent 4500" });
    expect(on("cinema Fri or Sat?", "en").plain).toMatchObject({ title: "Cinema", date: "2027-01-15" });
    expect(on("dinner Fri 7pm pizza or sushi?", "en")).toMatchObject({ kind: "poll", title: "Dinner", dayOut: true, date: "2027-01-15", from: "19:00", plain: { date: "2027-01-15", from: "19:00" } });
    expect(on("sushi or thai tonight?", "en").dayOut).toBeUndefined();
    expect(on("milk", "en").plain).toBeUndefined();
  });
  it.each([["elektřina do 15.", "cs", "2027-01-15", "Elektřina"], ["nájem do 1.", "cs", "2027-02-01", "Nájem"], ["prąd do 15.", "pl", "2027-01-15", "Prąd"], ["czynsz do piątku", "pl", "2027-01-15", "Czynsz"], ["rent by friday", "en", "2027-01-15", "Rent"]])(
    "%s: a bill and its last day is something to pay", (line, lang, date, title) => expect(on(line, lang)).toMatchObject({ kind: "task", date, title }));
  it("a trip until a day stays a trip", () => expect(on("dovolená do pátku", "cs").kind).toBe("event"));
  it("who brings it", () => {
    expect(on("přineseš chleba?", "cs")).toMatchObject({ kind: "shopping", items: ["Chleba"] });
    expect(on("przyniesiesz mleko?", "pl")).toMatchObject({ kind: "shopping", items: ["Mleko"] });
    expect(on("can you bring wine?", "en")).toMatchObject({ kind: "shopping", items: ["Wine"] });
  });
  it("24-26th: days, with one ending for both", () => {
    expect(on("parents coming over 24-26th", "en")).toMatchObject({ kind: "event", date: "2027-01-24", until: "2027-01-26" });
    expect(on("parents coming over 24-26th", "en").amount).toBeUndefined();
  });
  it("a birthday nobody gave a day says so", () => {
    expect(on("mum birthday", "en")).toMatchObject({ kind: "event", needsDay: true });
    expect(on("mum birthday 12th", "en").needsDay).toBeUndefined();
    expect(on("birthday party", "en").needsDay).toBeUndefined();
  });
  it("a job with a small number at the end isn't a cost, and running low is a list", () => {
    expect(on("pick up kids 3", "en").kind).toBe("task");
    expect(on("running low on dog food", "en")).toMatchObject({ kind: "shopping", items: ["Dog food"] });
  });
});
