import type { Guide } from "./types";

export const withChildren: Guide = {
  id: "with-children",
  en: {
    slug: "opposite-shifts-with-children",
    title: "Opposite shifts with children: finding time for two",
    description: "One of you on earlies, the other on lates: an example week, the hour when nobody is home, a five-minute handover and one evening that stays yours.",
    h1: "Opposite shifts with children: finding time for two",
    lead: "One of you leaves, the other comes home, and one of you is nearly always with the children. It works, and it’s often the reason you do it. What disappears is the two of you. So plan three things: the gap, the handover and one time that is only yours.",
    caption: "Example: Lucy works 14:00 to 22:00, Mark 6:00 to 14:00. Left half of a day is Lucy, right half is Mark.",
    sections: [
      { h: "The short version", body: [{ ol: [
        "Write both shifts next to each other, with the journey to work included.",
        "Find the hours when nobody is home, and arrange those once for the whole rota.",
        "Hand over through one shared list, not on the doorstep.",
        "Choose one time a week for the two of you, after the children are asleep or looked after.",
        "Agree now what happens when it falls through.",
      ] }] },
      { h: "An example week", body: [
        { p: "Mark works 6:00 to 14:00, Lucy 14:00 to 22:00, Monday to Friday, half an hour from home. If you swap shifts every week, the picture just flips." },
        { table: { head: ["Monday to Friday", "Who is home"], rows: [
          ["5:30 to 13:30", "Lucy"],
          ["13:30 to 14:30", "**nobody**"],
          ["14:30 to 22:30", "Mark"],
          ["After 22:30", "Both, one already asleep"],
          ["Saturday and Sunday", "Both, all day"],
        ] } },
        { p: "Five days of passing each other and two days together. That isn’t a sign that something is wrong with you. It’s arithmetic, and it helps to see it." },
      ] },
      { h: "First, the hour when nobody is home", body: [
        { p: "In the example it’s 13:30 to 14:30. School or nursery often covers it on normal days. The trouble is a holiday, a sick child or a late bus. So have two answers: the usual one, and a person you can ring." },
        { p: "Sometimes it’s easier to start an hour later than to find someone for every afternoon. “Could I start at 15:00 on school holidays?” is a smaller request than asking for another shift." },
      ] },
      { h: "A handover that takes five minutes", body: [
        { p: "Write it down during the day, in one list you both can open. The doorstep is a bad place to remember things." },
        { ul: [
          "What the children ate, and how they slept",
          "What school wants: money, a signature, gym shoes",
          "Who picks them up tomorrow",
          "One nice thing that happened, because whoever was at work missed it",
        ] },
      ] },
      { h: "One time that is only yours", body: [
        { p: "At the weekend the children have both of you, and that’s a good thing. It doesn’t mean the two of you have had time together. Pick one slot and treat it like a shift: Saturday from 20:30, when they’re asleep, or two hours on Sunday while a grandparent takes them." },
        { p: "If your weekends are full of shifts too, look for one swap a month that gives you the same evening off. One evening you can count on is worth more than four that might happen." },
      ] },
      { h: "Being home isn’t the same as being free", body: [
        { p: "When you compare your weeks, mark only the hours you could really spend together. An afternoon alone with two children is not free time, even if you’re not at work. If you mark it, the week looks better on paper than it is." },
      ] },
      { h: "When it falls through", body: [
        { p: "Shifts change, children get ill. Agree in advance that the slot moves within seven days and that whoever had to cancel suggests the new one." },
        { p: "And say it plainly to the children as well: “Dad wanted to come. Work changed his shift. On Saturday he’s home all day.” What happened, and when they’ll see him." },
      ] },
    ],
    own: {
      h: "Or find it with one link",
      body: "We make WeCanWhen, so read this part as an ad for our own tool. Tap only the parts of the day that are really free, for example an evening once the children are asleep, and send the link. Your partner taps theirs in the browser, sends it back, and you both see where you overlap. No app, no account. If there’s no overlap this week, you see that too, and you can send a new link for 14 days or the next four weekends.",
    },
    cta: "Find our evening",
    faq: [
      { q: "Is it better to be on opposite shifts or the same one?", a: "It depends on what you’re short of. On opposite shifts you need little childcare and have little time together. On the same shift it’s the other way round: your evenings match, but someone has to be with the children for the whole shift. Write both versions down for one week before you ask for a change." },
      { q: "We don’t have a single evening in common this week. Now what?", a: "Look at 14 days instead of 7. If there’s nothing there either, it’s time to swap one shift, not to try harder." },
      { q: "Who should do the chores?", a: "Whoever is home alone while the children are at school does the loud jobs and the long ones. Quiet ones can wait until the children are asleep. The time you share stays free of chores." },
    ],
  },
  cs: {
    slug: "opacne-smeny-s-detmi",
    title: "Opačné směny s dětmi: kde najít čas pro dva",
    description: "Jeden má ranní, druhý odpolední: příklad týdne, hodina, kdy není nikdo doma, předávka za pět minut a jeden večer, který zůstane vám dvěma.",
    h1: "Opačné směny s dětmi: kde najít čas pro dva",
    lead: "Jeden odchází, druhý přichází a u dětí je skoro vždycky jeden z vás. Funguje to a často je to přesně ten důvod, proč to tak máte. Jen na vás dva nezbývá čas. Naplánujte si proto tři věci: hodinu, kdy není nikdo doma, předávku a chvíli jen pro sebe.",
    caption: "Příklad: Lucie má odpolední od 14:00 do 22:00, Marek ranní od 6:00 do 14:00. U každého dne je vlevo Lucie, vpravo Marek.",
    sections: [
      { h: "Ve zkratce", body: [{ ol: [
        "Napište si obě směny vedle sebe, i s cestou do práce.",
        "Najděte hodiny, kdy není doma nikdo, a zařiďte na ně hlídání jednou pro celý rozpis.",
        "Vzkazy o dětech si předávejte přes jeden společný seznam, ne ve dveřích.",
        "Jednou týdně si nechte chvíli jen pro sebe, když děti spí nebo je někdo hlídá.",
        "Domluvte se už teď, co bude, když to nevyjde.",
      ] }] },
      { h: "Příklad jednoho týdne", body: [
        { p: "Marek pracuje od 6:00 do 14:00, Lucie od 14:00 do 22:00, od pondělí do pátku, půl hodiny od domova. Když si směny po týdnu střídáte, obrázek se jen otočí." },
        { table: { head: ["Pondělí až pátek", "Kdo je doma"], rows: [
          ["5:30 až 13:30", "Lucie"],
          ["13:30 až 14:30", "**nikdo**"],
          ["14:30 až 22:30", "Marek"],
          ["po 22:30", "oba, jeden už spí"],
          ["sobota a neděle", "oba, celý den"],
        ] } },
        { p: "Pět dní se míjíte a dva dny jste spolu. Neznamená to, že je mezi vámi něco špatně. Je to obyčejná matematika a je dobré ji vidět." },
      ] },
      { h: "Nejdřív hodina, kdy není nikdo doma", body: [
        { p: "V příkladu je to od 13:30 do 14:30. V běžný den ji často pokryje škola nebo školka. Problém jsou prázdniny, nemoc a zpožděný autobus. Mějte proto dvě řešení: to obvyklé a člověka, kterému se dá zavolat." },
        { p: "Někdy je snazší začínat v práci o hodinu později než každé odpoledne někoho shánět. „Šlo by o prázdninách začínat ve tři?“ projde snáz než žádost o jinou směnu." },
      ] },
      { h: "Předávka za pět minut", body: [
        { p: "Všechno si během dne pište do jednoho seznamu, který otevřete oba. Mezi dveřmi si člověk na nic nevzpomene." },
        { ul: [
          "Co děti jedly a jak spaly",
          "Co chce škola: peníze, podpis, cvičky",
          "Kdo je zítra vyzvedne",
          "Jedna hezká věc z dneška. Kdo byl v práci, ten u ní nebyl.",
        ] },
      ] },
      { h: "Chvíle jen pro vás dva", body: [
        { p: "O víkendu mají děti vás oba a to je dobře. Neznamená to ale, že jste měli čas i na sebe. Vyberte si jednu chvíli a berte ji jako směnu: sobotu od 20:30, až budou spát, nebo dvě hodiny v neděli, kdy si je vezme babička." },
        { p: "Když máte směny i o víkendech, zkuste jednou za měsíc jednu vyměnit tak, abyste měli volný stejný večer. Jeden večer, se kterým se dá počítat, je víc než čtyři, které možná vyjdou." },
      ] },
      { h: "Být doma neznamená mít volno", body: [
        { p: "Když porovnáváte týdny, označte jen hodiny, které opravdu můžete strávit spolu. Odpoledne se dvěma dětmi není volno, i když nejste v práci. Když ho označíte, bude týden na papíře vypadat líp, než jaký je." },
      ] },
      { h: "Když to nevyjde", body: [
        { p: "Směny se mění, děti stůňou. Domluvte se dopředu, že se váš čas přesune nejvýš o sedm dní a nový navrhne ten, komu do toho něco přišlo." },
        { p: "Řekněte to na rovinu i dětem: „Táta chtěl přijít. V práci mu změnili směnu. V sobotu je celý den doma.“ Co se stalo a kdy se uvidí." },
      ] },
    ],
    own: {
      h: "Nebo jedním odkazem",
      body: "WeCanWhen děláme my, takže tuhle část berte jako reklamu na vlastní nástroj. Naklikejte jen ty části dne, kdy máte opravdu volno, třeba večer, když už děti spí, a pošlete odkaz. Druhý ho otevře v prohlížeči, naklikne svoje, pošle ho zpátky a oba vidíte, kdy se potkáte. Bez aplikace, bez účtu. Když se tento týden nepotkáte, uvidíte i to a můžete poslat nový odkaz na 14 dní nebo na čtyři víkendy.",
    },
    cta: "Najít náš večer",
    faq: [
      { q: "Je lepší chodit na opačné směny, nebo na stejnou?", a: "Záleží na tom, co vám chybí. Na opačných potřebujete málo hlídání a máte málo společného času. Na stejné je to naopak: večery máte společné, ale na celou směnu musí být u dětí někdo jiný. Než si řeknete o změnu, napište si obě verze jednoho týdne." },
      { q: "Tento týden nemáme ani jeden společný večer. Co teď?", a: "Podívejte se na 14 dní místo 7. Když ani tam nic není, je čas vyměnit jednu směnu, ne se víc snažit." },
      { q: "Kdo má dělat domácí práce?", a: "Kdo je sám doma, když jsou děti ve škole, udělá to, co je hlučné nebo zdlouhavé. Tiché věci počkají, až budou děti spát. Společný čas zůstane bez domácích prací." },
    ],
  },
};
