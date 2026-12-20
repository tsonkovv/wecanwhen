# Privacy diff: PostHog EU as processor (WCW-193, WCW-D115) — APPROVED 2026-12-20

Status: **Plamen's legal yes 2026-12-20 13:46 UTC** (retention 1 year, IP discard ON, DPA signed). The English text is
in `src/app/privacy/page.tsx` and shows in the first release built with the PostHog key (`posthogLive`). The Czech text is for the Czech notice /
reviewer only: legal pages stay English on the site (WCW-D83).

Resolved: retention = one year; DPA signed; "Discard client IP data" ON (so the IP sentence is true). Transfers:
PostHog, Inc. is a US company; data is stored in the EU (Frankfurt), and the transfer sentence now names PostHog, Inc.
and points to the signed DPA, which includes the Standard Contractual Clauses, same as Supabase and Stripe.
Plamen: if the signed DPA relies on something else (e.g. the EU-US Data Privacy Framework only), tell us and we change
that one sentence.

## English (as coded; live in the first release built with the key)

### The short version — bullet replaced
- **Before:** No cookies, no analytics, no ad trackers. We count steps in the app as plain daily totals, with nothing that identifies you.
- **After:** No cookies and no ad trackers. Only if you tap “Yes” on our analytics question, we send seven anonymous usage steps to PostHog in the EU (see Analytics, only with your yes). We also count steps in the app as plain daily totals, with nothing that identifies you.

### What we count, and what we don’t — first sentence
- **Before:** We use no analytics, advertising or tracking tools.
- **After:** We use no advertising or tracking tools, and analytics only with your yes (below).

### New: Analytics, only with your yes (`#analytics`)
To see where people get stuck, we ask once whether we may send anonymous usage steps to PostHog, an analytics
service, in its EU region (Frankfurt, Germany). If you tap “No” or never answer, nothing is sent and PostHog is not
even loaded. If you tap “Yes”, your browser sends seven steps when they happen: a visit starting, a Free Together link
made, a link answered, an overlap shown, a plan added, the sign-up screen shown, and the summary before payment
shown. Each step carries only the part of the site (for example “landing” or “app”), the app’s language, the
kind of device (phone, tablet or computer), where the visit came from and our own campaign name in the link, the app
version, and a random ID that PostHog keeps in your browser so steps from the same browser can be put in order.

We never send your name, email, account, the people in your spaces, your plans, free times or shifts, link codes,
what you type, the full page address or the page you came from. We do not record your screen, we do not create a
profile of you, and we have asked PostHog not to keep your IP address or look up your location. If the app crashes,
the error type and the code line are sent, with emails, numbers and link details removed. PostHog keeps these events
for one year and then deletes them.

*(Followed by: “Your choice on this device: … [Turn analytics on / off]”.)*

### Cookies and storage on your device — new paragraph
The one exception is analytics: only after you tap “Yes”, PostHog keeps a random ID and its own settings in your
browser storage (keys starting with “ph_”). We also remember your answer (yes or no) on your device so we don’t ask
again. Tapping “No”, or turning analytics off above, removes PostHog’s storage.

### Legal bases — new bullet
- Analytics with PostHog: your consent (art. 6(1)(a) GDPR, and the consent rules for storing information on your device). You can withdraw it at any time on this page; that does not affect what was sent before.

### Who helps us run WeCanWhen — new bullet
- **PostHog** (PostHog Inc.): anonymous usage analytics, only with your yes. Stored in its EU region (Frankfurt, Germany).

### Transfers outside the EU — added sentence
- So is PostHog, Inc., our analytics provider, which is also based in the United States: the data processing agreement we signed with it includes the same clauses.

## Čeština (návrh, pro kontrolu — na webu zůstávají právní stránky anglicky)

### Stručně — odrážka
Žádné cookies a žádné reklamní sledovače. Jen pokud v otázce na analytiku klepneš na „Ano“, posíláme sedm
anonymních kroků používání do PostHog v EU (viz Analytika, jen s tvým souhlasem). Kroky v aplikaci také počítáme jako
prosté denní součty, bez čehokoli, co by tě identifikovalo.

### Co počítáme a co ne — první věta
Nepoužíváme reklamní ani sledovací nástroje a analytiku jen s tvým souhlasem (níže).

### Nové: Analytika, jen s tvým souhlasem
Abychom viděli, kde lidé uvíznou, jednou se zeptáme, jestli smíme posílat anonymní kroky používání do PostHog,
analytické služby, v její oblasti EU (Frankfurt, Německo). Když klepneš na „Ne“ nebo neodpovíš, nic se neposílá a
PostHog se ani nenačte. Když klepneš na „Ano“, tvůj prohlížeč posílá sedm kroků, když nastanou: začátek návštěvy,
vytvoření odkazu Free Together, odpověď na odkaz, zobrazení společného volna, přidání plánu, zobrazení registrace a
zobrazení souhrnu před platbou. Každý krok nese jen část webu (třeba „úvodní stránka“ nebo „aplikace“), jazyk
aplikace, druh zařízení (telefon, tablet, počítač), odkud návštěva přišla a název naší vlastní kampaně v odkazu,
verzi aplikace a náhodné ID, které PostHog uchovává v tvém prohlížeči, aby šly kroky ze stejného prohlížeče seřadit.

Nikdy neposíláme tvé jméno, e-mail, účet, lidi ve tvých prostorech, plány, volné časy ani směny, kódy odkazů, co
píšeš, celou adresu stránky ani stránku, ze které jsi přišel/přišla. Nenahráváme tvou obrazovku, nevytváříme tvůj
profil a požádali jsme PostHog, aby neuchovával tvou IP adresu ani neurčoval tvou polohu. Když aplikace spadne, pošle
se typ chyby a řádek kódu, bez e-mailů, čísel a údajů z odkazu. PostHog tyto události uchovává jeden rok a pak je smaže.

### Cookies a úložiště v zařízení — nový odstavec
Jedinou výjimkou je analytika: až po klepnutí na „Ano“ si PostHog ukládá v prohlížeči náhodné ID a vlastní nastavení
(klíče začínající „ph_“). Tvou odpověď (ano/ne) si pamatujeme v zařízení, abychom se neptali znovu. Klepnutí na „Ne“
nebo vypnutí analytiky výše úložiště PostHogu smaže.

### Právní základy — nová odrážka
Analytika s PostHog: tvůj souhlas (čl. 6 odst. 1 písm. a) GDPR a pravidla souhlasu pro ukládání informací do
zařízení, § 89 odst. 3 zákona o elektronických komunikacích). Souhlas můžeš kdykoli odvolat na této stránce; to
nemá vliv na to, co bylo odesláno předtím.

### Kdo nám pomáhá — nová odrážka
**PostHog** (PostHog Inc.): anonymní analytika používání, jen s tvým souhlasem. Uloženo v oblasti EU (Frankfurt, Německo).

### Předávání mimo EU — doplněná věta
Stejně tak PostHog, Inc., náš poskytovatel analytiky, který sídlí rovněž ve Spojených státech: smlouva o zpracování údajů, kterou jsme s ním uzavřeli, obsahuje tytéž doložky.
