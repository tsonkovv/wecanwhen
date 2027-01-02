import type { Guide } from "./types";

// The Google Calendar steps and names come from Google's own help page, read on 25 Dec 2026:
// https://support.google.com/calendar/answer/37082 (English and ?hl=cs). It describes them for a computer.
export const shareShifts: Guide = {
  id: "share-shifts",
  en: {
    slug: "share-your-shifts-with-your-partner",
    title: "How to share your shifts with your partner",
    description: "A photo of the rota, a shared Google Calendar, a shift app or one link: what your partner needs for each, what happens when a shift changes, and which to pick.",
    h1: "How to share your shifts with your partner",
    lead: "“When are you working next week?” If you hear that every Sunday, your rota lives in the wrong place. There are four ways to get it to your partner. Each one is best at something, and ours isn’t always the right one.",
    caption: "Example: Mia works 7:00 to 19:00 from Monday to Thursday, Ben works in an office. A photo shows Mia’s half. What you both want to know is the green part.",
    sections: [
      { h: "Which one to pick", body: [{ ul: [
        "**Your rota comes once a month and rarely changes:** send a photo.",
        "**You both already live in a calendar:** share a calendar.",
        "**You want your shifts, pay and leave in one place:** use a shift app.",
        "**You want to know when you’re both free, this week:** send one link.",
      ] }] },
      { h: "The four side by side", body: [{ table: { head: ["Way", "Your partner needs", "When a shift changes"], rows: [
        ["Photo", "Nothing", "You send a new one"],
        ["Shared calendar", "A calendar they really open", "You edit it, they have to look"],
        ["Shift app", "Often the same app", "You edit it, they have to look"],
        ["One link", "A browser", "You send a new link"],
      ] } }] },
      { h: "A photo of the rota", body: [
        { p: "Ten seconds, nothing to install. Three things make it much more useful:" },
        { ol: [
          "Crop it to your own row. Your colleagues’ names and shifts aren’t yours to send.",
          "Write what the letters mean. E, L and N say nothing to someone outside your work.",
          "When a new rota comes, delete the old photo, so nobody plans from the wrong one.",
        ] },
        { p: "What a photo can’t do is compare. Your partner still has to hold it next to their own week and work out what is left." },
      ] },
      { h: "A shared Google Calendar", body: [
        { p: "Good if you both use one already. Make a separate calendar just for shifts, so your other entries stay yours. Google’s help describes sharing on a computer:" },
        { ol: [
          "Open Google Calendar on a computer and find your shift calendar under “My calendars” on the left.",
          "Click the three dots next to it, then “Settings and sharing”.",
          "Under “Shared with”, click “Add people and groups” and enter your partner’s email address.",
          "Choose what they see. “See only free/busy (hide details)” shows when you’re busy and nothing else.",
          "Click “Send”. Your partner gets an email and has to click the link in it.",
        ] },
        { p: "If your pattern repeats, you don’t have to type it in every month. On four on, four off, enter the four shifts once and set each to repeat every 8 days. On 2-2-3 it’s every 14 days." },
      ] },
      { h: "A shift app", body: [
        { p: "Shift apps are made for patterns, overtime and leave. If you want all that, use one. Before you move your rota in, check two things: does your partner have to install it and sign up to see your shifts, and can you get your shifts out again if you stop using it?" },
      ] },
      { h: "Two mistakes that spoil any of them", body: [{ ul: [
        "**A night written on one day.** A night shift starts today and ends tomorrow. Enter it as 19:00 to 7:00 the next day, and block the sleep after it as well. Otherwise your partner sees a free morning that isn’t one.",
        "**A change nobody mentions.** Editing a calendar isn’t telling someone. Whoever’s shift changed says so the same day.",
      ] }] },
    ],
    own: {
      h: "One link",
      body: "We make WeCanWhen, so read this part as an ad for our own tool. It doesn’t replace your rota. It answers one question: when are you both free? It works in mornings, afternoons, evenings and nights, not in exact hours. You tap your free times, or choose your rota pattern and it fills in the week. Your partner opens the link in the browser, taps theirs and sends it back, and you both see where you overlap. Neither of you sees where the other works or what the shift is, only a name and free time. One link covers the next 7 days, 14 days or four weekends. No app, no account.",
    },
    cta: "Make our free-time link",
    faq: [
      { q: "How do I share my shifts without saying where I work?", a: "Share only the times. In Google Calendar that’s “See only free/busy (hide details)”. In a photo, crop off the header with the workplace. Our link carries the name you type, your free times and any ideas and votes you add, never your workplace or your shift. Anyone who has the link can see that much." },
      { q: "Can we use two of these at once?", a: "Yes, and many weeks that’s the best answer: the photo or the calendar for “when are you working”, and the link for “when do we see each other”." },
      { q: "We both work shifts. What then?", a: "Then each of you has to share, not just one. A single rota tells you when one person is off. For time together you need both, side by side." },
    ],
  },
  cs: {
    slug: "jak-sdilet-smeny-s-partnerem",
    title: "Jak sdílet směny s partnerem",
    description: "Fotka rozpisu, sdílený Kalendář Google, aplikace na směny, nebo jeden odkaz: co k tomu druhý potřebuje, co se stane při změně směny a co si vybrat.",
    h1: "Jak sdílet směny s partnerem",
    lead: "„Kdy máš příští týden směny?“ Jestli to u vás zní každou neděli, je rozpis na špatném místě. Jsou čtyři způsoby, jak ho dostat k druhému. Každý je v něčem nejlepší a ten náš není vždycky ten pravý.",
    caption: "Příklad: Míša má od pondělí do čtvrtka směny od 7:00 do 19:00, Ben pracuje v kanceláři. Fotka ukáže jen to, kdy pracuje Míša. Vás oba zajímá to zelené.",
    sections: [
      { h: "Co si vybrat", body: [{ ul: [
        "**Rozpis chodí jednou za měsíc a skoro se nemění:** pošlete fotku.",
        "**Oba už kalendář opravdu používáte:** nasdílejte kalendář.",
        "**Chcete mít na jednom místě směny, výplatu i dovolenou:** použijte aplikaci na směny.",
        "**Chcete vědět, kdy máte tento týden oba volno:** pošlete jeden odkaz.",
      ] }] },
      { h: "Čtyři způsoby vedle sebe", body: [{ table: { head: ["Způsob", "Co potřebuje druhý", "Když se směna změní"], rows: [
        ["Fotka", "nic", "pošlete novou"],
        ["Sdílený kalendář", "kalendář, do kterého se opravdu dívá", "upravíte ho, druhý se musí podívat"],
        ["Aplikace na směny", "často stejnou aplikaci", "přepíšete směnu, druhý se musí podívat"],
        ["Jeden odkaz", "prohlížeč", "pošlete nový odkaz"],
      ] } }] },
      { h: "Fotka rozpisu", body: [
        { p: "Deset vteřin a nic se neinstaluje. Líp poslouží, když uděláte tři věci:" },
        { ol: [
          "Ořízněte ji na svůj řádek. Jména a směny kolegů dál neposílejte.",
          "Připište, co znamenají písmena. R, O a N člověku mimo vaši práci nic neřeknou.",
          "Když přijde nový rozpis, starou fotku smažte, ať podle ní nikdo neplánuje.",
        ] },
        { p: "Porovnávat fotka neumí. Druhý si ji pořád musí přiložit ke svému týdnu a spočítat, co zbývá." },
      ] },
      { h: "Sdílený Kalendář Google", body: [
        { p: "Dobrá volba, pokud ho oba už používáte. Na směny si udělejte zvláštní kalendář, ať ostatní záznamy zůstanou jen vaše. Nápověda Googlu popisuje sdílení na počítači:" },
        { ol: [
          "Otevřete na počítači Kalendář Google a vlevo pod „Moje kalendáře“ najděte kalendář se směnami.",
          "Klikněte vedle něj na tři tečky a zvolte „Nastavení a sdílení“.",
          "V části „Sdíleno s“ klikněte na „Přidat lidi a skupiny“ a zadejte e-mail druhého.",
          "Vyberte, co uvidí. „Zobrazit pouze informace o dostupnosti (skrýt podrobnosti)“ ukáže jen to, kdy nemáte čas.",
          "Klikněte na „Odeslat“. Druhému přijde e-mail a musí v něm kliknout na odkaz.",
        ] },
        { p: "Když se rozpis pravidelně opakuje, nemusíte ho každý měsíc přepisovat. U čtyř dnů práce a čtyř dnů volna zadejte čtyři směny jednou a každé nastavte opakování po 8 dnech. U krátkého a dlouhého týdne po 14 dnech." },
      ] },
      { h: "Aplikace na směny", body: [
        { p: "Tyhle aplikace jsou dělané na rozpisy, přesčasy a dovolenou. Jestli to všechno chcete, jednu si vyberte. Než do ní rozpis přepíšete, zjistěte dvě věci: musí si ji druhý nainstalovat a registrovat se, aby vaše směny viděl? A dostanete směny zase ven, až ji přestanete používat?" },
      ] },
      { h: "Dvě chyby, které pokazí každý způsob", body: [{ ul: [
        "**Noční zapsaná do jednoho dne.** Noční začíná dnes a končí zítra. Zadejte ji od 19:00 do 7:00 dalšího dne a zablokujte i spánek po ní. Druhý jinak uvidí volné ráno, které volné není.",
        "**Změna, o které nikdo neřekne.** Upravit kalendář neznamená dát vědět. Komu se směna změnila, ten to řekne ještě ten den.",
      ] }] },
    ],
    own: {
      h: "Jeden odkaz",
      body: "WeCanWhen děláme my, takže tuhle část berte jako reklamu na vlastní nástroj. Rozpis nenahradí. Odpoví na jednu otázku: kdy máte oba volno? Počítá s rány, odpoledny, večery a nocemi, ne s přesnými hodinami. Naklikáte svoje volné časy, nebo vyberete typ rozpisu a týden se vyplní sám. Pošlete odkaz. Druhý ho otevře v prohlížeči, naklikne svoje, pošle ho zpátky a oba vidíte, kdy se potkáte. Ani jeden nevidí, kde ten druhý pracuje a jakou má směnu, jen jméno a volný čas. Jeden odkaz ukazuje příštích 7 dní, 14 dní nebo čtyři víkendy. Bez aplikace, bez účtu.",
    },
    cta: "Vytvořit náš odkaz",
    faq: [
      { q: "Jak sdílet směny a neprozradit, kde pracuju?", a: "Sdílejte jen časy. V Kalendáři Google je to „Zobrazit pouze informace o dostupnosti (skrýt podrobnosti)“. Z fotky odřízněte hlavičku s názvem pracoviště. V našem odkazu je jméno, které napíšete, vaše volné časy, a když je přidáte, i nápady, co podniknout, a hlasy pro ně. Pracoviště ani směna v něm nejsou. Tohle uvidí každý, kdo odkaz má." },
      { q: "Můžeme používat dva způsoby najednou?", a: "Ano a často je to nejlepší: fotka nebo kalendář na „kdy jsi v práci“ a odkaz na „kdy se uvidíme“." },
      { q: "Na směny chodíme oba. Co potom?", a: "Pak musíte sdílet oba, ne jen jeden. Z jednoho rozpisu se dozvíte, kdy má volno jeden člověk. Pro společný čas potřebujete mít vedle sebe oba rozpisy." },
    ],
  },
};
