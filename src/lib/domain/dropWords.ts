/**
 * What tells one kind of thing from another in a typed line (Wave 1, "Drop it in"): words for things to buy, things
 * to do, things to go to and things to pay, in English, Czech, Polish, and the everyday ones in Ukrainian and
 * Bulgarian. A star stands for any ending ("rohlik*" → rohlík, rohlíky, rohlíků), everything else is the whole word.
 * Compared without accents (`fold`), because people leave them out on a phone.
 *
 * Pure data and small helpers, no framework.
 */
import { fold } from "./dayWords";

/** One test for a list of words. A star takes up to five more letters, so "lek*" never swallows a long other word. */
export function wordTest(list: string): (word: string) => boolean {
  const exact = new Set<string>(), stems: string[] = [];
  for (const w of fold(list).split(/\s+/).filter(Boolean)) {
    if (w.endsWith("*")) stems.push(w.slice(0, -1));
    else exact.add(w);
  }
  return (word) => exact.has(word) || stems.some((s) => word.startsWith(s) && word.length <= s.length + 5);
}

/** On a shopping list and nowhere else. */
export const GROCERY = wordTest(`
milk bread breads butter eggs egg cheese yogurt* yoghurt* cream ham bacon sausage* chicken beef pork mince fish salmon tuna rice pasta noodles flour sugar
salt pepper oil vinegar ketchup mustard mayo mayonnaise honey jam cereal oats porridge muesli granola juice water cola coke lemonade crisps chips chocolate
biscuit* cookies icecream banana* apple apples orange oranges lemon* lime limes grape* strawberr* blueberr* raspberr* berries avocado* tomato* potato*
onion* garlic carrot* cucumber* lettuce salad spinach broccoli mushroom* courgette* zucchini sweetcorn beans lentils chickpeas peas tofu hummus nuts almonds
nappies nappy diaper* wipes tissues toilet loo shampoo conditioner soap toothpaste toothbrush* deodorant detergent softener washing-up tablets batter* lightbulb* bulbs
candles foil clingfilm litter medicine paracetamol ibuprofen plasters vitamins baguette* rolls buns tortillas wraps croissant* groceries stamps sponges
wrapping coriander herbs kale celery leek* pumpkin* pear pears peach* plum plums melon* watermelon* pineapple* mango* kiwi* spaghetti gnocchi couscous quinoa gravy custard marmalade nutella bagel* muffin* doughnut* donut*
sweets candy fries olives pickles capers sriracha wholemeal napkins sponge bleach matches razors kibble veg veggies fruit cordial tonic soda ale lager cider rosé
snacks nachos popcorn oatmilk mascara tampons pads formula parmesan mozzarella feta basil parsley ginger yeast baking crackers cheddar steak* turkey prosecco
mléko mlíko chleb chleba rohlík* housk* vejce vajíčka vajíček vajec máslo sýr sýry sýra jogurt* smetan* šunk* slanin* párky párek klobás* kuře kuřecí hovězí vepřové mleté maso
ryba ryby losos* tuňák* rýže rýži těstovin* špaget* nudle mouka mouku mouky cukr cukru sůl pepř olej olivový ocet kečup hořčice hořčici majonéz* med džem marmeláda marmeládu kaše
vločky müsli musli čaj čaje džus džusy voda vodu vody minerálk* kola kolu kofola kofolu brambůrky brambůrek čokolád* sušenk* zmrzlin* banán* jablka jablko jablek pomeranč* citron*
hrozny jahod* avokád* rajčat* rajče rajčete brambor* cibul* česnek česneku mrkev mrkve okurk* paprika papriku papriky papriček salát saláty špenát brokolice brokolici žampion* cuket* kukuřic* fazole čočk*
hrášek ořechy ořechů plenky plenek plínky ubrousky ubrousků kapesníky kapesníčky toaleťák toaleťáky toaletní kuchyňské šampon* mýdlo mýdla pasta pastu kartáček kartáčky prášek jar aviváž
pytle pytlíky baterie baterky žárovka žárovky žárovku svíčky alobal granule stelivo krmivo ibalgin paralen náplasti vitamíny kvasnice droždí tvaroh tvarohu kefír pečivo bageta bagetu bagety tortilly strouhanka
prací tablety houbičky houba houbu hrušk* broskv* švestk* meloun* ananas* mango kiwi hroznové celer kopr petržel pažitku pažitka koriandr bazalka bazalku zázvor kvasnice mák skořici skořice vanilk* kakao kokos strúhanka
špek slaninu krůtí krůta filé mražen* pizza zelenina zeleninu ovoce knedlík* houby žvýkačk* bonbon* bonbóny nanuk* tonic sirup limonád* piv vín balen* tvarůžky hermelín eidam gouda parmazán mozzarell* rukol* polníč* toustový toust*
mleko chleb chleba bułk* bulk* jajka jajek jaja masło masła ser sery sera śmietan* szynk* boczek kiełbas* parówk* kurczak* wołowin* wieprzowin* mielone mięso mięsa ryby łosoś łososia tuńczyk* ryż ryżu makaron*
mąka mąkę mąki cukier cukru sól pieprz oliwa oliwę ocet musztard* dżem dżemu płatki herbata herbatę herbaty sok soki soku woda wodę wody chipsy czekolad* ciastka ciasteczka lody lodów
jabłka jabłek pomarańcz* cytryn* winogron* truskawk* awokado pomidor* ziemniak* cebul* czosnek czosnku marchew* ogórk* ogórek papryk* sałat* szpinak brokuł* pieczark* cukini* kukurydz* fasol* ciecierzyc*
groszek orzechy orzechów pieluch* pieluszk* chusteczki chusteczek papier ręczniki ręcznik szampon* mydło pasta pastę szczoteczk* proszek płyn tabletki worki baterie żarówk* świeczki folia folię karma karmę żwirek
gruszk* brzoskwin* śliwk* arbuz* melon* ananas* mango kiwi seler koper koperek pietruszk* kolendra kolendrę bazylia bazylię imbir cynamon wanili* kakao kokos bułka tarta filet* mrożon* warzywa owoce pierogi pierogów
pieczarki kapust* rzodkiew* rukola rukolę buraki buraków gumy żelki cukierki napoje syrop oranżad* piw win parówki kabanos* oscypek mozzarell* parmezan żółty chrupki paluszki majonez* keczup* przyprawy
apap ibuprom plastry witaminy drożdże twaróg twarogu kefir bagietk* tortille płyn przekąski
молоко хліб масло яйця сир йогурт рис макарони цукор сіль олія чай сік вода банани яблука помідори картопля цибуля морква огірки підгузки
мляко хляб яйца сирене кашкавал захар сол олио ориз домати картофи лук ябълки банани вода сок памперси
`);

/** Two words that only mean shopping together. */
export const GROCERY_PAIR = /(?<![\p{L}\d])(ice cream|toilet paper|loo roll|kitchen roll|bin bags?|bin liners?|washing powder|washing up liquid|dishwasher tabs|cat food|dog food|olive oil|baby food|oat milk|toaletni papir|papirove uterky|kuchynske uterky|prasek na prani|pasta na zuby|pastu na zuby|pytle do kose|pytle na odpadky|zradlo pro (?:psa|kocku|kocky)|papier toaletowy|papieru toaletowego|recznik papierowy|reczniki papierowe|proszek do prania|pasta do zebow|paste do zebow|worki na smieci|karma dla (?:psa|kota)|plyn do (?:naczyn|prania|plukania))(?![\p{L}\d])/u;

/** Food you can also go out for: with a day, somebody or a question it is a plan, on its own it is shopping. */
export const EITHER = wordTest(`pizza pizzu pizzy pizze pizzę coffee beer beers wine tea sushi burger burgers cake káva kávu kafe pivo piva pivko víno vína dort dorty kawa kawę kawy kawka kawkę piwo piwa piwko wino wina tort ciasto kebab kebaba
кава каву пиво вино піца піцу кафе бира пица gin rum vodka whisky`);

/** Food that is bought, and at an hour is what we eat then: "pasta tonight 8pm". */
export const DISH = wordTest(`pasta noodles spaghetti gnocchi steak* chicken salmon tacos tortillas wraps lasagna lasagne těstovin* špaget* gnocchi kuře losos* knedlík* makaron* pierogi kurczak* łosoś stek* макарони`);

const UNTIL = "by|before|until|till|do|pred|przed|до|перед|преди";
/** The day or hour after it is when it has to be here, not when it begins: "pasta by 6pm". The reader of days may take the word along: "by friday". */
export const BY = new RegExp(`(?<![\\p{L}\\d])(?:${UNTIL})\\s*$`, "u");
export const BY_FIRST = new RegExp(`^\\s*(?:${UNTIL})\\s`, "u");

/** Something people go to, come to or do together. */
export const EVENT = wordTest(`
dinner lunch breakfast brunch supper drinks pub bar cinema movie movies film theatre theater concert gig show festival party bday anniversary wedding bbq barbecue picnic trip holiday holidays getaway visit date
walk hike swim swimming gym yoga run football tennis padel bowling climbing match game museum gallery zoo beach skiing sauna meeting meet meetup appointment doctor doctors gp dentist vet physio haircut hairdresser
barber christening funeral sleepover playdate flight train rehearsal choir recital roast takeaway takeout karaoke quiz christmas xmas easter halloween nye panto ballet opera musical exhibition market fair carnival fireworks practice training lesson lessons class classes interview exam ceremony graduation sleepovers brunch reservation booking table zbiórka zbiórkę trening treningu trénink tréninku zkouška zkoušku zkoušky pohovor hodina hodinu lekce egzamin rozmowa rezerwacja rezerwację rezervace rezervaci wigilia wigilię święta wielkanoc velikonoce štědrý ples opera operu balet balety výstava výstavu wystawa wystawę ognisko táborák masáž masaż masáže masażu pilates cycling camping airbnb parents' disco reunion brunches sunday-roast
večeře večeři večeří oběd obědy obídek snídaně snídani brunch hospoda hospody hospodu bar kino kina film divadlo divadla koncert koncertu festival* oslava oslavu oslavy párty party mejdan výročí svatba svatbu svatby gril grilování grilovačka grilovačku
piknik výlet výlety dovolená dovolenou dovolené návštěva návštěvu rande procházka procházku procházky túra túru tůra plavání bazén bazénu fitko posilovna posilovny jóga jógu běhání fotbal hokej zápas deskovky deskovek muzeum muzea zoo lyže lyžování lyžovačka
sauna sauny saunu schůzka schůzku schůzky sraz doktor doktora doktorka doktorku lékař lékaře zubař zubaře zubařka veterinář veterináře veterina kadeřník kadeřníka kadeřnice kadeřnici holič holiče rodičovská rodičovské besídka besídku vánoce silvestr aquapark bowling chata chatu chalupa chalupu
kolacja kolację kolacji obiad obiadu obiadek śniadanie śniadania pub bar kino kina teatr teatru koncert* festiwal* impreza imprezę imprezy imprezka parapetówka parapetówkę rocznica rocznicę wesele wesela ślub ślubu grill grilla piknik* wycieczka wycieczkę wycieczki wakacje urlop urlopu
wizyta wizytę wizyty odwiedziny randka randkę randki spacer spaceru spacerek wędrówka basen basenu siłownia siłownię siłowni joga jogę bieganie piłka mecz meczu planszówki planszówek muzeum zoo narty nart sauna saunę spotkanie spotkania
lekarz lekarza lekarka dentysta dentysty dentystę weterynarz weterynarza fryzjer fryzjera wywiadówka zebranie zebrania kręgle kręgielnia działka działkę działce grzyby grzybobranie sylwester domówka domówkę
вечеря вечерю обід сніданок кіно театр концерт свято вечірка вечірку прогулянка прогулянку похід зустріч лікар лікаря стоматолог побачення
вечеря обяд закуска кино театър концерт парти празник рожден разходка среща лекар зъболекар екскурзия
`);
export const BIRTHDAY = /(?<![\p{L}\d])(birthday|bday|b-day|narozeniny|narozenin|narozky|narozek|svatek|urodziny|urodzin|urodzinki|imieniny|imienin|день народження|уродини|рожден ден)(?![\p{L}\d])/u;
/** "… party", "… tea": a birthday that is a get-together has hours. */
export const PARTY = /(?<![\p{L}\d])(party|dinner|lunch|drinks|oslava|oslavu|vecere|veceri|obed|impreza|impreze|kolacja|kolacje|obiad)(?![\p{L}\d])/u;

/** Going somewhere: what follows is a plan, though it begins with a verb. */
export const GO = wordTest(`go going see visit meet meeting watch catch let's lets jít jdeme půjdeme pojďme pojedeme jedeme jet zajít zajdeme zajedeme vyrazit vyrazíme sejít sejdeme setkat potkat navštívit přijede přijedou přijde přijdou
iść idziemy pójdziemy chodźmy jedziemy jechać pojechać pojedziemy pójść wyjść wyskoczyć wyskoczymy spotkać spotkajmy spotykamy odwiedzić przyjeżdża przyjeżdżają przyjdzie przyjdą wpadają wpada йдемо підемо піти поїхати зустрітися отиваме ходим`);

/** Around the house, or a job by its name. */
export const CHORE = wordTest(`
bin bins rubbish trash garbage recycling compost laundry dishes dishwasher hoovering vacuuming ironing mopping dusting cleaning homework taxes passport mot lawn chores
koš koše košem popelnice popelnici popelnic smetí odpad odpadky tříděný plasty papír sklo prádlo prádla praní nádobí myčka myčku vysávání luxování uklízení úklid žehlení kytky květiny úkoly úkol daně přiznání stk domácí oprava opravu revize revizi
śmieci smieci śmietnik kosz pranie prania naczynia zmywarka zmywarkę odkurzanie sprzątanie prasowanie kwiatki kwiaty lekcje podatki pit przegląd domowa domową domowe zadanie zadania naprawa naprawę kuweta kuwetę rachunki
сміття прання посуд прибирання вікна окна okna oken windows gutters квіти боклук боклука пране чинии чистене цветя
`);

/** Begins a job for somebody. English has no form that gives a verb away, so the usual ones are listed. */
export const DO = wordTest(`
call ring phone email text message write book reserve order pay fix repair clean wash hoover vacuum mop tidy take put pick drop collect return send post renew cancel check change charge feed walk water mow iron cook bake make prepare prep pack unpack sort print sign
register apply find ask tell remind finish submit do install update clear empty replace move sell organise organize schedule confirm download upload scan measure paint assemble build set turn defrost bring water fill refill weed rake sweep bleed descale reply rsvp research plan choose
zavol* vynes* vynes vynést vyndej vyndat umyj umyt umýt ukliď uklid* nezapom* objednej objednat zaplat* oprav opravit vyzvedn* odvez* odvést odvézt pošli poslat napiš napsat zařiď zařídit připrav připravit vyper vyprat zalij zalít
zkontroluj zkontrolovat ověřit zjistit zarezervuj zarezervovat rezervuj rezervovat přihlásit odhlásit připomeň vrať vrátit vyměnit vyřídit sehnat domluvit podepsat vytisknout nakrmit vyvenčit venčit zamést vytřít vyluxovat vysát posekat udělat udělej upéct uvařit
zadzw* wynie* wynieś posprząt* sprzątnąć zrób zrobić umyj umyć pamięt* zamów zamówić zapłać zapłacić napraw naprawić odbierz odebrać zawieź zawieźć wyślij wysłać napisz napisać przygotuj przygotować sprawdź sprawdzić zarezerwuj zarezerwować
umów umówić zapisz zapisać oddaj oddać wymień wymienić załatw załatwić kupić nakarm nakarmić podlej podlać odkurz odkurzyć wypierz wyprać upiec ugotować przypomnij podpisać wydrukować skosić
подзвонити зателефонувати винести помити прибрати зробити забрати оплатити замовити обади изхвърли измий почисти направи плати вземи
`);
/** Nouns that end like a Czech or Polish verb does. */
const NOT_VERBS = wordTest(`výlet salát kabát let svět květ koncert dort sport test internet projekt chat byt list most čet pult start klient host rozpočet účet počet léčit salat internet kabaret bufet
noc moc koc materac plac pomoc piec owoc tysiąc miesiąc wieniec koniec chłopiec taniec pajac pałac dziadowic`);
/** "vynést", "zavolat", "péct"; "wynieść", "zadzwonić", "upiec": the plain form of a verb, when it leads the line. */
export function isInfinitive(raw: string, english = false): boolean {
  const w = fold(raw), l = raw.toLowerCase();
  if (w.length < 4 || NOT_VERBS(w) || EVENT(w) || GROCERY(w)) return false;
  // In an English line "dentist", "carpet" and "visit" end the same way: only what no English word ends in counts.
  if (english) return /ć$|(?:ovat|ít|ýt|át|ést|ézt|ti|ти|тися)$/u.test(l) && !/^[a-z]+ti$/.test(l);
  return /ć$/.test(l) || /(?:at|it|et|yt|out|ovat|nout|ist|yst|ast|ust|ezt|est|ect|eci|oct|oci|zt)$/.test(w) || /(?:ac|ic|yc|ec|sc|zc|uc)$/.test(w) || /(?:ти|тися|тись)$/.test(w);
}

/** Fetching: of something to buy it is shopping, of anything else a job ("pick up Leo"). */
export const FETCH = /^(?:get|grab|pick up|take|vezmi|vem|vzit|vezmes|vezmete|prines|prineses|prinesete|przynies|przyniesiesz|przyniesiecie|bring|wez|wezmiesz|wezmiecie|вземи|вземеш|візьми|візьмеш)(?:\s+(?:on the way|cestou|po ceste|po drodze|по дорозі|по пътя))?(?:\s+(?:some|from|at|z|ze|v|ve|w|we|od|із|з|от)\s+\p{L}+)?\s+/u;
/** "Buy", "we're out of": what follows goes on the list. */
export const BUY = /^(?:(?:please|pls|prosim|prosze)\s+)?(?:(?:we |i )?(?:need(?: to (?:buy|get)| (?:some )?more)?|have no(?: more)?|no more|buy|(?:(?:nearly |almost )?out of|(?:running )?low on)|ran out of|we're out of|we're (?:running )?low on|were out of|shopping list|shopping|nakupni seznam|seznam|lista zakupow|lista|kup(?:it|te|ime)?|nakoup(?:it)?|koupit|dokoupit|dos(?:el|l[oay]?)|dochazi|chybi|(?:uz )?neni|(?:uz )?nemame|nie ma(?: juz)?|nie mamy(?: juz)?|(?:вже )?немає|няма|potrebujeme|potrebuju|potrebuji|nakup|kup(?:ic|cie|my)?|kupic|dokupic|koupis|koupite|kupisz|kupicie|купиш|купите|zakupy|brakuje(?: nam)?|skonczyl[oay]?(?: sie)?|potrzebujemy|potrzebuje|potrzebne|trzeba kupic|musime koupit|treba koupit|купити|купи|купить|треба купити|да купим|купете)(?: nam| jeste| jeszcze)?(?: on the way| cestou| po ceste| po drodze| по дорозі| по пътя)?)\s*[:,-]?\s+/u;

/** Money changes hands. */
export const PAID = /(?<![\p{L}\d])(paid|spent|cost|costs|transfer|przelac|przelej|przelew|prevest|preved|owe|owes|bought|zaplatil[aiy]?|zaplaceno|platil[aiy]?|zaplatit|zaplat|zaplatime|stal[oay]?|utratil[aiy]?|koupil[aiy]?|dluzim|dluzi|zaplacil[aei]*(?:m|s|smy)?|zaplacilem|zaplacilam|zaplacic|placil[aei]*(?:m|s|smy)?|zaplacone|wydal[aei]*(?:m|s|smy)?|kosztowal[aoy]?|kupil[aei]*(?:m|s|smy)?|wisze|заплатив|заплатила|заплатили|платив|платих|платила|плати|платихме|платено)(?![\p{L}\d])/u;
/** The same word beside the name, once whoever paid is out of the line: "pizza platil Petr", "pizza paid by Sam". */
export const PAID_BESIDE = /(?:^|\s)(?:paid|zaplatil[aiy]?|platil[aiy]?|zaplacil[aei]*|placil[aei]*|заплатив|заплатила|платив|платила|платил|плати)(?:\s+by)?$/u;
/** A list that begins with a place: "nákup v Lidlu" is where to go, not what to bring. */
export const PLACE = /^(?:v|ve|w|we|u|at|in|в|у|във)\s+\p{L}/u;
/** Said before what it was for: it goes from the cost's name. */
export const PAID_LEAD = /^(?:(?:i|we|jsem|jsme|ja|my)\s+)?(?:have\s+|'ve\s+)?(?:paid|pay|split|rozdelit|rozdel|podzielic|podziel|spent|transfer|owes?|przelac|przelej|przelew|prevest|preved|zaplatil[aiy]?|zaplatit|platil[aiy]?|utratil[aiy]?|zaplacil[aei]*(?:m|s|smy)?|zaplacilem|zaplacilam|zaplacic|placil[aei]*(?:m|s|smy)?|wydal[aei]*(?:m|s|smy)?|заплатив|заплатила|платих)(?:\s+(?:jsem|jsme|si|sis))?(?:\s+(?:for|on|off|za|na|за))?(?=\s|$)/u;
export const COST = wordTest(`rent tax bill bills childcare nursery taxi uber bolt petrol gas fuel electricity electric internet broadband insurance deposit tickets ticket parking groceries subscription netflix spotify mortgage fine fee fees toll hotel airbnb phone
daň poplatek poplatky nájem nájemné nájmu taxi taxík benzín benzin nafta naftu elektřina elektřinu elektrika elektriku plyn internet pojištění pojistka pojistku záloha zálohu účtenka účet faktura fakturu lístky lístek jízdenky parkování parkovné nákup nákupy hotel hypotéka hypotéku splátka dálniční předplatné školka školku školné kroužek kroužky obědy
czynsz czynszu podatek taxi taksówka taksówkę benzyna benzynę paliwo prąd gaz internet ubezpieczenie kaucja kaucję rachunek rachunki faktura fakturę bilety bilet parking zakupy hotel kredyt rata ratę abonament przedszkole składka mandat paliwa
оренда таксі бензин світло газ квитки рахунок наем ток такси бензин билети сметка`);
/** "new school shoes", "nové boty": something to buy, if nothing says otherwise. */
export const NEW = /^(?:new|novy|nova|nove|novou|nowy|nowa|nowe|новий|нова|нове|нові|нов|нови)\s+\p{L}/u;
/** A present is bought, whoever it is for. */
export const GIFT = wordTest("present presents gift gifts dárek dárky dárku prezent prezenty prezentu подарунок подарък");

/** Asks the others something. */
export const ASK = /^(?:(?:tak|a|ok|hey|so|hej|no)\s+)?(what|what's|whats|which|who|who's|whos|where|when|how|why|should|shall|do|does|did|are|is|can|could|co|kam|kde|kdy|kdo|jak|jaky|jaka|jake|jakou|jakej|ktery|ktera|ktere|kterou|ktery|proc|kolik|koho|komu|cim|chcete|chceme|mame|gdzie|kiedy|kto|jaki|jakie|jaka|jakiego|ktory|ktora|ktore|ktorego|ile|dlaczego|czy|kogo|czym|chcecie|bierzemy|що|де|куди|коли|хто|який|яка|яке|скільки|чи|какво|къде|кога|кой|коя|кое|колко|да ли)(?![\p{L}\d])/u;
/** Asks with a question mark only: "any ideas for our anniversary?", "máte někdo vrtačku?". */
export const ASK_ANY = /^(any|anyone|anybody|somebody|nejak\p{L}*|nekdo|mate|mas|ktos|jakies|jakis|macie|masz|хтось|маєш|маєте|якісь|имаш|имате|някой|muzes|muzete|mozesz|mozecie|можеш|можете|hodi se|vyhovuje|pasuje|odpowiada|підходить|удобно ли)(?![\p{L}\d])/u;
/** "Can someone walk the dog?", "může někdo vyzvednout…", "czy ktoś może…": asks for a job to be done. */
export const REQUEST = /^(?:(?:can|could|would|will) (?:someone|somebody|anyone|anybody|you|u|we|one of (?:you|us))(?: please| pls)?|(?:muze|mohl by|muzes|mohla bys|mohl bys|muzete|zvladne)(?: (?:prosim|nekdo|to|mi|nam))*|(?:czy )?(?:(?:ktos|moze ktos|ktos moze|mozesz|moglbys|moglabys|mozecie)(?: (?:prosze|moglby|moze|mi|nam))*)|(?:хтось може|може хтось|можеш|чи може хтось|може ли някой|можеш ли|някой може ли)(?: да)?)\s+/u;
/** "Who's up for bowling Saturday?", "kdo jde v pátek na pivo?": an invitation; what follows is the plan. */
export const INVITE = /^(?:(?:who'?s|who is|anyone|anybody|is anyone|somebody) (?:up|in|game|keen|down) for|who(?:'?s| is)? coming (?:to|for)|who (?:wants|fancies)(?: to(?: (?:come|go)(?: to)?)?)?|(?:do you |anyone |anybody )?fancy|(?:shall we|should we|let'?s|lets|(?:do you )?want to|wanna) (?:do|have|grab|go for|go to|go)|up for|(?:nekdo|kdo) (?:jde|pujde|chce|ma chut)(?: na)?|(?:ktos|kto) (?:idzie|pojdzie|chce|ma ochote)(?: na)?|хто (?:йде|піде|хоче)(?: на)?|кой (?:иде|идва|иска)(?: на)?)\s+(?:(?:a|an|some)\s+)?/u;
/** "Drinks Friday anyone?": asked at the end. */
export const ANYONE = /[\s,]+(?:anyone|anybody)(?=\s*[?!]*$)/iu;
/** To be done or paid by then, in one word. */
export const DUE = /(?<![\p{L}\d])(?:due|splatn(?:ost|e|a|y)|platne do|termin platnosci)(?![\p{L}\d])/u;
/** Early by nature, or late: which seven "7:30" is. */
export const MORNING = /(?<![\p{L}\d])(?:breakfast|brunch|morning|flight|fly|plane|train|bus|coach|airport|ferry|run|gym|swim|school|nursery|work|shift|alarm|wake|sunrise|assembly|snidane|snidani|rano|dopoledne|vlak|autobus|let|letadlo|sniadanie|pociag|samolot|lot|сніданок|вранці|потяг|закуска|сутрин\p{L}*|влак)(?![\p{L}\d])/u;
export const LATE = /(?<![\p{L}\d])(?:tonight|evening|night|vecer|wieczor(?:em)?|ввечері|увечері|вечері|вечерта|party|parties)(?![\p{L}\d])/u;
/** Said outright that it is the evening, whatever else the line is about. */
export const EVENING = /^(?!.*(?<![\p{L}\d])(?:morning|breakfast|brunch|rano|snidane|sniadanie|вранці|зранку|сутринта|сніданок|закуска)(?![\p{L}\d])).*(?<![\p{L}\d])(?:tonight|evening|vecer|wieczor(?:em)?|ввечері|увечері|вечерта)(?![\p{L}\d])/u;
/** Of these, the ones a yes or a no answers. */
export const ASK_YES_NO = /^(?:should|shall|do|does|did|are|is|can|could|chcete|chceme|mame|czy|chcecie|bierzemy|чи|да ли|mate|mas|macie|masz|маєш|маєте|имаш|имате|muzes|muzete|mozesz|mozecie|можеш|можете|hodi se|vyhovuje|pasuje|odpowiada|підходить|удобно ли)$/u;
export const ASK_LATER = /(?<![\p{L}\d])(co|kam|kde|kdy|kdo|jaky|jakou|ktery|ktera|gdzie|kiedy|kto|jaki|jakie|ktory|ktora|what|where|when|which|who|що|де|коли|хто|какво|къде|кога|кой)(?![\p{L}\d])[^?]*\?\s*$/u;

/** Between two answers: "pizza or sushi", "kino nebo divadlo", "piątek czy sobota", "Fri/Sat". Not in "w/ Tom". */
export const OR = /\s+(?:or|nebo|anebo|ci|czy|albo|lub|vs\.?|versus|або|чи|или)\s+|\s*(?<!\d|(?<![\p{L}\d])[wbc])\/(?!\d)\s*/gu;
export const AND = /\s*(?:,|;|\+|&|\n)\s*|\s+(?:and|'?n'?|a|i|oraz|plus|та|и|і)\s+/gu;

/** With somebody: "coffee with Anna", "pivo s Petrem", "kawa z Olą", "oběd u mamky". */
export const WITH = /(?<![\p{L}\d])(?:with|w\/|s|se|u|z|ze|з|із|у|със|с)\s*(?<=[\s/])\p{L}{2,}/u;

/** Left hanging at an end once the day or the hour is out. */
export const HANGING = "due|before|at|on|from|by|this|next|for|the|in|until|till|v|ve|na|o|od|do|s|w|we|z|za|u|po|pro|dla|kolem|około|koło|в|у|о|на|за|від|до|от|към|през|a|i|and|or";

/** When something usually is, by its name, in every language: [hours, what it is by day]. */
export const SLOTS: [RegExp, string, string][] = ([
  ["breakfast|snidane|snidani|sniadanie|sniadania|снiданок|сніданок|закуска", "09:00", "10:00"],
  ["brunch|brunche", "11:00", "13:00"],
  ["lunch|obed|obedy|obidek|obiad|obiadu|obiadek|обiд|обід|обяд", "12:30", "13:30"],
  ["coffee|tea|kava|kavu|kafe|kavicka|kawa|kawe|kawka|kawke|кава|каву|кафе", "15:00", "16:00"],
  ["dinner|supper|vecere|veceri|kolacja|kolacje|kolacji|pizza|pizzu|pizze|pizzy|sushi|вечеря|вечерю|пiца|піца|пица|roast|takeaway|takeout", "19:00", "21:00"],
  ["drinks|beer|beers|wine|pub|bar|pivo|piva|pivko|vino|hospoda|hospody|hospodu|drink|piwo|piwa|piwko|wino|пиво|вино|бира", "20:00", "22:00"],
  ["cinema|movie|movies|film|kino|kina|theatre|theater|divadlo|divadla|teatr|teatru|concert|koncert|koncertu|gig|кiно|кіно|кино|театр|концерт|party|impreza|impreze|imprezka|oslava|mejdan", "20:00", "22:00"],
] as [string, string, string][]).map(([w, a, b]) => [new RegExp(`(?<![\\p{L}\\d])(?:${fold(w)})(?![\\p{L}\\d])`, "u"), a, b]);
