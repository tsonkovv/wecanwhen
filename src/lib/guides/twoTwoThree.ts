import type { Guide } from "./types";

// The counts in this text (7 evenings, 2 full days, 26 weekends, 7 days for two shifts of leave)
// come from the app's own rota maths: guides.test.ts works them out from rotation.ts.
export const twoTwoThree: Guide = {
  id: "two-two-three",
  en: {
    slug: "2-2-3-schedule-days-off-together",
    title: "2-2-3 schedule: when are you both off?",
    description: "The 2-2-3 (Pitman) pattern day by day: which evenings and weekends you share with a partner on Monday to Friday, and what changes if you both work it.",
    h1: "On a 2-2-3 schedule, when are you both off?",
    lead: "Two on, two off, three on, then the other way round. From inside, a 2-2-3 rota feels random. It isn’t: the same two weeks repeat all year. Once you know which week you’re in, you know which evenings belong to both of you.",
    caption: "Example: Eva works 7:00 to 19:00 on a 2-2-3 rota, Adam works in an office. Left half of a day is Eva, right half is Adam.",
    weeks: ["The long week", "The short week"],
    sections: [
      { h: "The short version", body: [{ ul: [
        "You work 7 days out of every 14, in blocks of two, two and three.",
        "Every second weekend is free, from Friday to Sunday.",
        "With a partner on Monday to Friday, you share 7 evenings in every two weeks. Two of them end a whole day off together.",
        "Two shifts of leave in the right place give you seven days off in a row.",
      ] }] },
      { h: "The two weeks, day by day", body: [
        { p: "We start on a Monday, with 12-hour shifts from 7:00 to 19:00 and a partner in an office from 9:00 to 17:00. We assume your block of three runs from Friday to Sunday. If yours falls on other days, slide the table until it fits. You still share 7 evenings and 2 whole days, but the two days may not be one weekend." },
        { table: { head: ["Day", "Long week", "Short week"], rows: [
          ["Monday", "work", "**evening together**"],
          ["Tuesday", "work", "**evening together**"],
          ["Wednesday", "**evening together**", "work"],
          ["Thursday", "**evening together**", "work"],
          ["Friday", "work", "**evening together**"],
          ["Saturday", "work", "**whole day**"],
          ["Sunday", "work", "**whole day**"],
        ] } },
        { p: "The long week is the one with five shifts, the short week has two. By an evening together we mean 18:00 to 22:00 with neither of you at work. On a working day you’re home around 19:30. That’s still dinner together, just don’t plan anything bigger." },
      ] },
      { h: "What to do with the long week", body: [
        { p: "You have Wednesday and Thursday evening. Decide on Sunday which one is yours and what it’s for. The other one can go to the washing, a friend or an early night." },
        { p: "On Saturday and Sunday your partner is home and you’re not. It goes better when they plan something of their own than when they spend the weekend waiting for 19:30." },
      ] },
      { h: "What to do with the short week", body: [
        { p: "This is your week: three evenings and a whole weekend. Put visits, trips and family here. You already know every free weekend for months ahead, so write them all into both calendars now, before somebody else fills them." },
      ] },
      { h: "If your 2-2-3 is on nights", body: [
        { p: "The same seven evenings stay shared. What you lose is the morning after the last night of each block, when you sleep: Wednesday in the long week, Monday and Friday in the short one. With a partner in an office that costs you no shared time, because they’re at work then." },
        { p: "And you gain something on the working weekend. You’re home on Saturday and Sunday afternoon, from when you wake up until you leave." },
      ] },
      { h: "If you both work 2-2-3", body: [{ ul: [
        "**Same crew.** You’re off on the same days: all seven in every two weeks, and every second weekend together.",
        "**Opposite crews.** One works exactly when the other is off, so you never have a whole day off together. If you’re both on days, what’s left is the evening from about 19:30.",
        "**What to ask for.** If you’re on opposite crews, ask whether one of you can change crew. That one change takes you from no shared days off to seven in every two weeks.",
      ] }] },
      { h: "Seven days off for two shifts of leave", body: [
        { p: "Take leave on Wednesday and Thursday of a short week, or on Monday and Tuesday of a long one. The free days on both sides join up and you’re off for seven days in a row. A partner on Monday to Friday needs five days of leave for the same seven, so agree on it early. And ask how much leave a 12-hour shift takes. It is often counted in hours." },
      ] },
    ],
    own: {
      h: "Or let one link work it out",
      body: "We make WeCanWhen, so read this part as an ad for our own tool. It knows this pattern on day shifts: open the page, choose “From my rota”, then Pitman 2-2-3, and pick the day your last long week started. Your week fills in. It counts evenings after a shift as free too, so tap away the ones you don’t want to plan on. Then send the link. Your partner taps their times in the browser, sends it back, and you both see where you overlap. No app, no account.",
    },
    cta: "Fill in my 2-2-3 week",
    faq: [
      { q: "How many weekends off do you get on a 2-2-3 schedule?", a: "Every second one, from Friday to Sunday. That’s 26 of the 52 weekends in a year, before leave and swaps." },
      { q: "How do I know which week I’m in?", a: "Look at the weekend. If you work it, this is the long week. If it’s free, this is the short one." },
      { q: "What if somebody swaps a shift with me?", a: "Then the pattern is wrong for those days only, not for good. Whoever swapped tells the other one the same day and suggests a new time for whatever fell through." },
    ],
  },
  cs: {
    slug: "kratky-a-dlouhy-tyden-kdy-mate-oba-volno",
    title: "Krátký a dlouhý týden: kdy máte oba volno?",
    description: "Krátký a dlouhý týden den po dni: které večery a víkendy máte společné, když druhý pracuje od pondělí do pátku, a co když takhle děláte oba.",
    h1: "Krátký a dlouhý týden: kdy máte oba volno?",
    lead: "Dva dny v práci, dva volno, tři v práci, a pak obráceně. Na první pohled to vypadá nahodile, ale pořád dokola se opakují stejné dva týdny. Jakmile víte, ve kterém jste, víte i to, které večery patří vám oběma.",
    caption: "Příklad: Eva má směny od 7:00 do 19:00, Adam pracuje v kanceláři. U každého dne je vlevo Eva, vpravo Adam.",
    weeks: ["Dlouhý týden", "Krátký týden"],
    sections: [
      { h: "Ve zkratce", body: [{ ul: [
        "Pracujete 7 dní ze 14, vždy dva nebo tři dny v kuse.",
        "Každý druhý víkend je volný, od pátku do neděle.",
        "Když druhý pracuje od pondělí do pátku, máte za dva týdny 7 společných večerů. Dva z nich patří k celému společnému dni volna.",
        "Dovolená na dvě směny ve správnou chvíli znamená sedm dní volna v kuse.",
      ] }] },
      { h: "Oba týdny den po dni", body: [
        { p: "Začínáme pondělím, směny jsou od 7:00 do 19:00 a druhý z vás je v kanceláři od 9:00 do 17:00. Počítáme s tím, že trojice směn vychází na pátek až neděli. Jestli ji máte jinak, tabulku si posuňte tak, aby seděla. Společných zůstane 7 večerů i 2 celé dny, ale nemusí to být jeden víkend." },
        { table: { head: ["Den", "Dlouhý týden", "Krátký týden"], rows: [
          ["pondělí", "práce", "**společný večer**"],
          ["úterý", "práce", "**společný večer**"],
          ["středa", "**společný večer**", "práce"],
          ["čtvrtek", "**společný večer**", "práce"],
          ["pátek", "práce", "**společný večer**"],
          ["sobota", "práce", "**celý den**"],
          ["neděle", "práce", "**celý den**"],
        ] } },
        { p: "Dlouhý týden je ten s pěti směnami, krátký má dvě. Společným večerem myslíme čas od 18:00 do 22:00, kdy nikdo z vás není v práci. V pracovní den jste doma kolem 19:30. Na společnou večeři to stačí, nic většího na ten večer neplánujte." },
      ] },
      { h: "Co s dlouhým týdnem", body: [
        { p: "Máte středeční a čtvrteční večer. V neděli se domluvte, který z nich je váš a na co bude. Ten druhý nechte na praní, na kamarády nebo na spánek." },
        { p: "O víkendu je jeden doma a druhý v práci. Je lepší, když si ten doma naplánuje něco svého, než když celý víkend čeká na půl osmou." },
      ] },
      { h: "Co s krátkým týdnem", body: [
        { p: "Tohle je váš týden: tři večery a celý víkend. Sem patří návštěvy, výlety a rodina. Volné víkendy znáte na měsíce dopředu, tak si je všechny zapište do obou kalendářů hned, než vám je zaplní někdo jiný." },
      ] },
      { h: "Krátký a dlouhý týden s nočními", body: [
        { p: "Společných sedm večerů zůstává. Přijdete o ráno po poslední noční v každém bloku, kdy se spí: v dlouhém týdnu o středu, v krátkém o pondělí a pátek. Když je druhý v kanceláři, o žádný společný čas tím nepřicházíte, protože je v tu dobu v práci." },
        { p: "A pracovní víkend je dokonce lepší než s denními. V sobotu i v neděli jste spolu odpoledne, od probuzení do odchodu na směnu." },
      ] },
      { h: "Když takhle děláte oba", body: [{ ul: [
        "**Stejná směna.** Volno máte ve stejné dny: všech sedm za dva týdny a každý druhý víkend spolu.",
        "**Opačná směna.** Jeden je v práci přesně tehdy, když má druhý volno, takže společný celý den nemáte nikdy. Když máte oba denní, zbývají vám večery zhruba od 19:30.",
        "**O co si říct.** Pokud máte opačné směny, zeptejte se, jestli může jeden z vás přejít k druhému na směnu. Tahle jediná změna znamená sedm společných dnů volna za dva týdny místo žádného.",
      ] }] },
      { h: "Sedm dní volna za dovolenou na dvě směny", body: [
        { p: "Vezměte si dovolenou na středu a čtvrtek v krátkém týdnu, nebo na pondělí a úterý v dlouhém. Volné dny z obou stran se spojí a máte sedm dní v kuse. Kdo pracuje od pondělí do pátku, potřebuje na stejných sedm dní pět dní dovolené, tak se domluvte včas. A pozor, dovolená se odečítá v hodinách: dvanáctihodinová směna jí ubere víc než osmihodinová." },
      ] },
    ],
    own: {
      h: "Nebo ať to spočítá odkaz",
      body: "WeCanWhen děláme my, takže tuhle část berte jako reklamu na vlastní nástroj. Krátký a dlouhý týden s denními směnami zná: otevřete stránku, zvolte „Podle mého rozpisu“, pak Krátký a dlouhý týden a vyberte den, kdy vám naposledy začal dlouhý týden. Týden se vyplní sám. Za volné počítá i večery po směně, takže ty, na které nechcete nic plánovat, zase zrušte. Pak pošlete odkaz. Druhý ho otevře v prohlížeči, naklikne svoje časy, pošle ho zpátky a oba vidíte, kdy se potkáte. Bez aplikace, bez účtu.",
    },
    cta: "Vyplnit můj týden",
    faq: [
      { q: "Kolik volných víkendů má krátký a dlouhý týden?", a: "Každý druhý, od pátku do neděle. Za rok je to 26 víkendů z 52, bez dovolené a výměn." },
      { q: "Jak poznám, jestli mám krátký, nebo dlouhý týden?", a: "Podívejte se na víkend. Když jste o něm v práci, je to dlouhý týden. Když máte volno, je to krátký." },
      { q: "Co když si s někým vyměním směnu?", a: "Rozpis nesedí jen v těch dnech, ne napořád. Kdo směnu měnil, řekne to druhému ještě ten den a navrhne nový čas za to, co padlo." },
    ],
  },
};
