import type { Guide } from "./types";

export const nights: Guide = {
  id: "nights",
  en: {
    slug: "one-of-you-works-nights",
    title: "How to plan a week when one of you works nights",
    description: "A filled-in example week, the four kinds of time you still share on nights, and a ten-minute Sunday routine for couples on different shifts.",
    h1: "How to plan a week when one of you works nights",
    lead: "One of you gets home as the other gets up. You don’t need a perfect calendar for that. You need to know which hours of this week belong to both of you, and to decide about two of them before the week fills up.",
    caption: "Example: Anna works three nights, Tom works in an office. Left half of a day is Anna, right half is Tom.",
    sections: [
      { h: "The short version", body: [{ ol: [
        "Both of you write down your shifts for the next seven days.",
        "After each night, write in sleep too, as if it were part of the shift.",
        "Mark what is left and compare.",
        "Choose two times you share, and say what they are for.",
        "When a shift changes, move that time the same day. Don’t drop it.",
      ] }] },
      { h: "Why the morning after a night doesn’t count", body: [
        { p: "On paper, someone who finishes at 7:00 is free from 7:00. In real life they come home, eat something and go to bed. Plan that morning as time together and one of you will be tired, the other disappointed. So block it from the start. How long is up to the person who worked. Ask, don’t guess." },
      ] },
      { h: "An example week", body: [
        { p: "Anna works nights from 19:00 to 7:00 on Monday, Tuesday and Wednesday. Tom works from 9:00 to 17:00, Monday to Friday. Tom is home at 17:30, Anna leaves at 18:15." },
        { table: { head: ["Day", "Anna", "Time they share"], rows: [
          ["Monday", "Night from 19:00", "17:30 to 18:15, before Anna leaves"],
          ["Tuesday", "Sleeps, night again", "17:30 to 18:15"],
          ["Wednesday", "Sleeps, night again", "17:30 to 18:15"],
          ["Thursday", "Home at 7:30, sleeps, no shift", "The evening from 17:30, a slow one"],
          ["Friday", "Off", "The evening from 17:30"],
          ["Saturday and Sunday", "Off", "All day"],
        ] } },
        { p: "Three times 45 minutes, two evenings and a weekend. When you live through a week like this, it can feel as if you never see each other. Written down, you can see what to protect." },
      ] },
      { h: "Four kinds of time you share", body: [{ ul: [
        "**The handover.** Half an hour between one coming home and the other leaving. Eat together and say what happened today. Leave bills and plans for another time.",
        "**The slow evening.** The evening after the last night. Food at home, a film. Don’t invite anyone.",
        "**The full evening.** Both of you rested. This is the one to plan: go out, see friends, or finally talk about the thing you’ve been putting off.",
        "**The day off together.** Keep half of it for yourselves. Chores will take the whole day if you let them.",
      ] }] },
      { h: "Choose two before the week fills up", body: [
        { p: "One full evening and one part of a shared day off. Put both in your calendars and give them a name: “dinner, just us”, not “free”. Whoever wants that time instead has to ask both of you." },
        { p: "Some weeks have no shared evening at all. Then take a handover and put one thing in it, for example breakfast when one of you comes home and the other leaves. And look one week further, so you at least know when the next evening comes." },
      ] },
      { h: "The hours you spend alone", body: [
        { p: "Give them a job. Whoever is home alone in the evening does the shopping, the washing and whatever needs paying. Then the time you share isn’t spent on a to-do list. One list you both can see makes this easier." },
      ] },
      { h: "When the rota changes", body: [
        { p: "It will. So agree on one rule in advance: the person whose shift moved suggests the new time, the same day. “Thursday is gone, lunch on Saturday instead?” is a plan. “Sorry, I’m working” is a cancelled evening." },
      ] },
      { h: "Ten minutes on Sunday", body: [
        { p: "Same time every week, phones on the table:" },
        { ol: [
          "Has anything changed in either rota?",
          "When are we both free?",
          "Which two times do we keep?",
          "Who does what while the other one works?",
        ] },
      ] },
    ],
    own: {
      h: "Or do it with one link",
      body: "We make WeCanWhen, so read this part as an ad for our own tool. Everything above also works on paper. If you’d rather not draw a table every week: tap when you’re free, or choose your rota pattern and it fills in the week. Send the link. Your partner taps theirs in the browser, sends it back, and you both see where you overlap. No app, no account.",
    },
    cta: "Find our free evening",
    faq: [
      { q: "How much time do we really share on four nights on, four off?", a: "With a partner in an office from 9:00 to 17:00, on average 14 evenings in four weeks. On 4 of those days you’re both off during the day too, and one of the 4 starts with the morning after a night. We count an evening as 18:00 to 22:00 with no shift on either side. The longest stretch without a shared evening is four evenings." },
      { q: "Should we plan something for the day after the last night?", a: "Yes, but only what you can cancel without losing money or anyone sulking. Dinner at home, yes. Theatre tickets, better the day after." },
      { q: "What if my partner won’t install another app?", a: "Then don’t ask them to. A photo of the rota, a sheet of paper on the fridge or a link that opens in the browser is enough." },
    ],
  },
  cs: {
    slug: "kdyz-jeden-chodi-na-nocni",
    title: "Jak si naplánovat týden, když jeden chodí na noční",
    description: "Vyplněný příklad týdne, čtyři druhy společného času při nočních a deset minut v neděli. Pro páry s různými směnami.",
    h1: "Jak si naplánovat týden, když jeden z vás chodí na noční",
    lead: "Jeden se vrací domů, když druhý vstává. Dokonalý kalendář na to nepotřebujete. Potřebujete vědět, které hodiny tohoto týdne patří vám oběma, a na dvou z nich se domluvit dřív, než se týden zaplní.",
    caption: "Příklad: Jana má tři noční, Petr pracuje v kanceláři. U každého dne je vlevo Jana, vpravo Petr.",
    sections: [
      { h: "Ve zkratce", body: [{ ol: [
        "Oba si zapište směny na příštích sedm dní.",
        "Po každé noční zapište i spánek, jako by patřil ke směně.",
        "Označte, co zbývá, a porovnejte to.",
        "Vyberte dva společné termíny a řekněte si, na co budou.",
        "Když se směna změní, společný termín ještě ten den přesuňte. Nerušte ho.",
      ] }] },
      { h: "Proč se ráno po noční nepočítá", body: [
        { p: "Na papíře má člověk po noční od sedmi volno. Ve skutečnosti přijde domů, něco sní a jde spát. Když si na to ráno něco naplánujete, jeden bude unavený a druhý zklamaný. Proto ho rovnou zablokujte. Na jak dlouho, to ví nejlíp ten, kdo byl v práci. Neodhadujte to, zeptejte se." },
      ] },
      { h: "Příklad jednoho týdne", body: [
        { p: "Jana má v pondělí, úterý a středu noční od 19:00 do 7:00. Petr pracuje od pondělí do pátku od 9:00 do 17:00. Petr je doma v 17:30, Jana odchází v 18:15." },
        { table: { head: ["Den", "Jana", "Společný čas"], rows: [
          ["pondělí", "noční od 19:00", "17:30 až 18:15, než Jana odejde"],
          ["úterý", "spí, večer noční", "17:30 až 18:15"],
          ["středa", "spí, večer noční", "17:30 až 18:15"],
          ["čtvrtek", "v 7:30 doma, spí, bez směny", "večer od 17:30, spíš klidný"],
          ["pátek", "volno", "večer od 17:30"],
          ["sobota a neděle", "volno", "celý den"],
        ] } },
        { p: "Třikrát 45 minut, dva večery a víkend. Uprostřed takového týdne můžete mít pocit, že se vůbec nevidíte. Na papíře je vidět, co si hlídat." },
      ] },
      { h: "Čtyři druhy společného času", body: [{ ul: [
        "**Předávka.** Půlhodina mezi příchodem jednoho a odchodem druhého. Najezte se spolu a řekněte si, co bylo dnes. Účty a plány nechte na jindy.",
        "**Klidný večer.** Večer po poslední noční. Jídlo doma, film. Návštěvu nezvěte.",
        "**Celý večer.** Oba jste odpočatí. Na tenhle si něco naplánujte: jděte ven, za přáteli, nebo si konečně promluvte o tom, co odkládáte.",
        "**Společný den volna.** Půlku si nechte pro sebe. Domácí práce jinak zaberou celý den.",
      ] }] },
      { h: "Vyberte dva termíny, než se týden zaplní", body: [
        { p: "Jeden celý večer a kus společného dne volna. Zapište si je oba do kalendáře a pojmenujte je: „večeře, jen my dva“, ne „volno“. Kdo bude ten čas chtít na něco jiného, musí se zeptat vás obou." },
        { p: "Některý týden společný večer nevyjde. Pak si na předávku naplánujte jednu věc, třeba snídani, když se jeden vrací a druhý odchází. A podívejte se o týden dál, ať aspoň víte, kdy ten večer přijde." },
      ] },
      { h: "Co s hodinami, kdy je každý sám", body: [
        { p: "Využijte je na domácnost. Kdo je večer sám doma, nakoupí, vypere a zaplatí, co je potřeba. Společný čas pak nepadne na seznam úkolů. Pomůže jeden seznam, do kterého vidíte oba." },
      ] },
      { h: "Když se rozpis změní", body: [
        { p: "Změní se. Domluvte se proto dopředu na jednom pravidle: komu se posunula směna, navrhne ještě ten den nový termín. „Čtvrtek nevyjde, co oběd v sobotu?“ je plán. „Promiň, jsem v práci“ je zrušený večer." },
      ] },
      { h: "Deset minut v neděli", body: [
        { p: "Každý týden ve stejnou dobu, telefony na stole:" },
        { ol: [
          "Změnilo se někomu něco v rozpisu?",
          "Kdy máme oba volno?",
          "Které dva termíny si necháme pro sebe?",
          "Kdo co zařídí, když bude druhý v práci?",
        ] },
      ] },
    ],
    own: {
      h: "Nebo jedním odkazem",
      body: "WeCanWhen děláme my, takže tuhle část berte jako reklamu na vlastní nástroj. Všechno, co jste tu zatím četli, zvládnete i na papíře. Jestli nechcete každý týden kreslit tabulku: naklikejte, kdy máte volno, nebo vyberte typ rozpisu a týden se vyplní sám. Pošlete odkaz. Druhý ho otevře v prohlížeči, naklikne svoje časy, pošle ho zpátky a oba vidíte, kdy se potkáte. Bez aplikace, bez účtu.",
    },
    cta: "Najít náš společný večer",
    faq: [
      { q: "Kolik času spolu opravdu máme, když má jeden čtyři noční a čtyři dny volna?", a: "Když je druhý v kanceláři od 9:00 do 17:00, je to v průměru 14 večerů za čtyři týdny. Ve 4 z těch dnů máte oba volno i přes den a jeden z nich začíná ránem po noční. Večer počítáme od 18:00 do 22:00, když ani jeden nemá směnu. Nejdéle jste bez společného večera čtyři dny po sobě." },
      { q: "Máme něco plánovat na den po poslední noční?", a: "Ano, ale jen něco, co se dá zrušit zadarmo a bez výčitek. Večeře doma ano, lístky do divadla radši na další den." },
      { q: "Co když druhý nechce instalovat další aplikaci?", a: "Tak to po něm nechtějte. Stačí fotka rozpisu, papír na lednici nebo odkaz, který se otevře v prohlížeči." },
    ],
  },
};
