import type { Guide } from "./types";

export const withChildren: Guide = {
  id: "with-children",
  en: {
    slug: "opposite-shifts-with-children",
    title: "Opposite shifts with children: finding time for two",
    description: "One of you on earlies, the other on lates: a filled-in example week, the hour when nobody is home, a handover that takes five minutes, and one evening that stays yours.",
    h1: "Opposite shifts with children: finding time for two",
    lead: "One of you leaves, the other comes home, and somebody is always with the children. It works, and it’s often the reason you do it. What disappears is the two of you. So plan three things: the gap, the handover and one time that is only yours.",
    caption: "Example: Lucy works 14:00 to 22:00, Mark 6:00 to 14:00. Left half of a day is Lucy, right half is Mark.",
    people: ["Lucy", "Mark"],
    sections: [
      { h: "The short version", body: [{ ol: [
        "Write both shifts next to each other, with the journey to work included.",
        "Find the hours when nobody is home, and arrange those once for the whole rota.",
        "Hand over through one shared list, not on the doorstep.",
        "Choose one time a week for the two of you, after the children are asleep or looked after.",
        "Agree now what happens when it falls through.",
      ] }] },
      { h: "An example week", body: [
        { p: "Mark works 6:00 to 14:00, Lucy 14:00 to 22:00, Monday to Friday, half an hour from home. If you swap shifts every other week, the picture just flips." },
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
        { p: "Sometimes it’s easier to move half an hour at work than to find someone for every afternoon. “Could I start at 14:30 on school holidays?” is a smaller request than asking for another shift." },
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
      body: "We make WeCanWhen, so read this part as an ad for our own tool. Tap only the hours that are really free, for example after bedtime, and send the link. Your partner taps theirs in the browser, sends it back, and you both see where you overlap. No app, no account. If there’s no overlap this week, you see that too, and you can look at 14 days or the next four weekends instead.",
    },
    cta: "Find our evening",
    faq: [
      { q: "Is it better to be on opposite shifts or the same one?", a: "It depends on what you’re short of. On opposite shifts you need little childcare and have little time together. On the same shift it’s the other way round: your evenings match, but someone has to be with the children for the whole shift. Write both versions down for one week before you ask for a change." },
      { q: "We don’t have a single evening in common this week. Now what?", a: "Look at 14 days instead of 7. If there’s nothing there either, it’s time to swap one shift, not to try harder." },
      { q: "Who should do the chores?", a: "Whoever is home alone while the children are at school or asleep does what makes noise or takes long. The time you share stays free of it." },
    ],
  },
  cs: {
    slug: "prace-na-smeny-s-detmi",
    title: "Práce na směny s dětmi: kde najít čas pro dva",
    description: "Jeden má ranní, druhý odpolední: vyplněný příklad týdne, hodina, kdy není nikdo doma, předávka za pět minut a jeden večer, který zůstane vám dvěma.",
    h1: "Práce na směny s dětmi: kde najít čas pro dva",
    lead: "Jeden odchází, druhý přichází a u dětí je vždycky někdo. Funguje to a často je to přesně ten důvod, proč to tak máte. Co zmizí, jste vy dva. Naplánujte si proto tři věci: mezeru, předávku a jeden čas jen pro sebe.",
    caption: "Příklad: Lucie má odpolední od 14:00 do 22:00, Marek ranní od 6:00 do 14:00. Levá půlka dne je Lucie, pravá Marek.",
    people: ["Lucie", "Marek"],
    sections: [
      { h: "Ve zkratce", body: [{ ol: [
        "Napište si obě směny vedle sebe, i s cestou do práce.",
        "Najděte hodiny, kdy není doma nikdo, a zařiďte je jednou pro celý rozpis.",
        "Předávejte si děti přes jeden společný seznam, ne ve dveřích.",
        "Vyberte jeden čas týdně jen pro vás dva, až děti spí nebo je někdo hlídá.",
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
        { p: "Pět dní se míjíte a dva dny jste spolu. Není to známka, že je mezi vámi něco špatně. Je to počítání a pomáhá ho vidět." },
      ] },
      { h: "Nejdřív hodina, kdy není nikdo doma", body: [
        { p: "V příkladu je to od 13:30 do 14:30. V běžný den ji často pokryje škola nebo školka. Problém jsou prázdniny, nemoc a zpožděný autobus. Mějte proto dvě řešení: to obvyklé a člověka, kterému se dá zavolat." },
        { p: "Někdy je snazší posunout v práci půlhodinu než každé odpoledne někoho shánět. „Šlo by o prázdninách začínat v půl třetí?“ je menší prosba než žádost o jinou směnu." },
      ] },
      { h: "Předávka za pět minut", body: [
        { p: "Pište si ji během dne do jednoho seznamu, který otevřete oba. Mezi dveřmi se na věci vzpomíná špatně." },
        { ul: [
          "Co děti jedly a jak spaly",
          "Co chce škola: peníze, podpis, cvičky",
          "Kdo je zítra vyzvedne",
          "Jedna hezká věc, která se stala, protože ten v práci u ní nebyl",
        ] },
      ] },
      { h: "Jeden čas jen pro vás dva", body: [
        { p: "O víkendu mají děti vás oba a to je dobře. Neznamená to ale, že jste spolu byli i vy dva. Vyberte jeden čas a berte ho jako směnu: sobota od 20:30, až budou spát, nebo dvě hodiny v neděli, kdy si je vezme babička." },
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
      body: "WeCanWhen děláme my, takže tuhle část berte jako reklamu na vlastní nástroj. Naklikejte jen hodiny, kdy máte opravdu volno, třeba až děti spí, a pošlete odkaz. Druhý naklikne svoje v prohlížeči, pošle ho zpátky a oba vidíte, kdy se potkáte. Bez aplikace, bez účtu. Když se tento týden nepotkáte, uvidíte i to a můžete zkusit 14 dní nebo čtyři víkendy.",
    },
    cta: "Najít náš večer",
    faq: [
      { q: "Je lepší chodit na opačné směny, nebo na stejnou?", a: "Záleží na tom, co vám chybí. Na opačných potřebujete málo hlídání a máte málo společného času. Na stejné je to naopak: večery vám sedí, ale na celou směnu musí být u dětí někdo jiný. Než si řeknete o změnu, napište si obě verze jednoho týdne." },
      { q: "Tento týden nemáme ani jeden společný večer. Co teď?", a: "Podívejte se na 14 dní místo 7. Když ani tam nic není, je čas vyměnit jednu směnu, ne se víc snažit." },
      { q: "Kdo má dělat domácí práce?", a: "Kdo je sám doma, když jsou děti ve škole nebo spí, udělá to, co je hlučné nebo zdlouhavé. Společný čas zůstane bez nich." },
    ],
  },
};
