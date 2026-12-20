# Privacy diff: calendar import v1 (WCW-198, WCW-D118) — NOT PUBLISHED, needs Plamen's legal yes

Status: **prepared only.** `/privacy` is unchanged in this PR. When Plamen says yes, one PR puts the English
text below into `src/app/privacy/page.tsx` and sets `IMPORT_COUNT_ON = true` in
`src/lib/domain/importCount.ts` in the same change. Legal pages stay English on the site (WCW-D83); the Czech
text is for review and the Czech notice only.

## What changes in the product (facts the text must match)
- Import reads an `.ics` file (Google, Apple, Outlook export) or a `.csv` shift rota **on the device**. The file is
  not uploaded, stored or logged. Nothing is saved before the person taps Keep in the preview.
- Kept: start, end and "busy" for the chosen 4, 8 or 12 weeks, as ordinary busy times in the person's spaces
  (synced like any busy time when they use an account; others in the space see "busy" only). If ticked, the rest
  of 08:00–22:00 on those days is marked free.
- On the device only: which busy times came from which import (source type ics/csv, date, entry ids and a
  one-way hash per event time for dedupe). Never a title, description, place, attendee, organiser, link,
  attachment, file name or calendar name. Calendar names show in the preview and are dropped with it.
- Delete: "Delete" on an import removes all its busy times for everyone in the person's spaces; painted or typed
  times stay. Times can also be changed or removed one by one in Find time.
- Counting (only after this yes): one aggregate daily number per import step (started, preview shown, completed,
  failed with a reason bucket, deleted, plan exported as .ics), split by file type, a count bucket (0, 1–9, 10–49,
  50–199, 200+), window weeks, app language and kind of device. No user, space, device id, file content, date or
  time. Table `public.import_counts`, migration `20261220153000_calendar_import_counts.sql`.

## English

### "Calendar files" section — replaced
- **Before:** When you import a calendar file (.ics), it is read on your device. Only the busy times you choose to
  keep are added to your plans, and they are synced only if you use an account.
- **After (heading "Calendar files and shift rotas"):** When you import a calendar file (.ics) or a shift rota
  (.csv), it is read on your device and is never uploaded or saved. You see a preview first; nothing is kept until
  you tap Keep. We keep only when you are busy (start and end) for the weeks you pick, and, if you tick it, the
  rest of 08:00–22:00 on those days as free. Event titles, notes, places, people, links, attachments and calendar
  names are never kept. People in your spaces see “busy”, never what it is. These times are synced only if you
  use an account. Your device remembers which times came from which import, so you can delete them all at once
  under Bring in your calendar; your own times stay.

### "What we count, and what we don't" — new sentence at the end of the FUNNEL_COUNT_ON paragraph
We also count calendar imports the same way: an import started, its preview shown, kept, failed (with a general
reason such as “not a calendar file”), deleted, and a plan saved to a calendar app, split by the file type, a rough
number of busy times (for example “10–49”), the number of weeks and the same language and device kind. Never the
file, its name or anything in it.

## Czech (for review; site stays English)

### „Soubory kalendáře" — nahrazeno
Když načteš soubor kalendáře (.ics) nebo rozpis směn (.csv), přečte se v tvém zařízení a nikam se nenahrává ani
neukládá. Nejdřív uvidíš náhled; nic se neuloží, dokud neklepneš na Ponechat. Necháme si jen to, kdy jsi
obsazený (začátek a konec) na vybrané týdny, a pokud to zaškrtneš, zbytek času 08:00–22:00 v těch dnech jako
volno. Názvy událostí, poznámky, místa, lidi, odkazy, přílohy ani názvy kalendářů si nikdy nenecháme. Lidé ve
tvých prostorech vidí „obsazeno“, nikdy co to je. S účtem se tyto časy synchronizují. Tvoje zařízení si pamatuje,
které časy pocházejí z kterého načtení, takže je můžeš smazat najednou v Načti svůj kalendář; tvoje vlastní časy
zůstanou.

### „Co počítáme" — nová věta
Stejně počítáme i načítání kalendáře: zahájení, zobrazení náhledu, ponechání, chybu (s obecným důvodem, třeba
„není to soubor kalendáře"), smazání a uložení plánu do kalendáře, rozdělené podle typu souboru, přibližného
počtu časů (např. „10–49"), počtu týdnů, jazyka a druhu zařízení. Nikdy soubor, jeho název ani nic z něj.

## Open for Plamen
1. Legal yes on the English text above (and the counting sentence) → then the follow-up PR publishes it and
   turns counting on. Until then the feature works and nothing is counted.
2. Migration `20261220153000_calendar_import_counts.sql` applied to live (needed before counting is on; harmless before).
