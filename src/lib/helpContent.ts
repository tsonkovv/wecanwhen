import { WEEK_PICTURE } from "./domain/weekPictureFlag";
import { msg } from "./i18n/msg";

/**
 * In-app help (WCW-206, Muse queue item 15). Short answers to what people ask
 * most: shifts and rota, a partner who hasn't answered, splitting a bill, Pro,
 * cancelling and refunds, privacy and your data, signing in. Every answer must say what the
 * terms, privacy page and Pro screens say; the full text stays on /terms and
 * /privacy, linked from the answer. Numbers come from OFFER (offer.ts) and the
 * email from BRAND, never written into the text.
 *
 * Writing an answer: the question the way a person asks it; two or three short
 * sentences, naming the buttons exactly as the app shows them; at most one link.
 * Text goes through msg() here and tr() where shown, like every UI string.
 * `words` are extra search words people type that the answer doesn't use.
 */
export type HelpTopic = "rota" | "link" | "costs" | "pro" | "privacy" | "account";

export interface HelpArticle {
  id: string;
  topic: HelpTopic;
  q: string;
  a: string;
  words?: string;
  link?: { href: string; label: string };
  /** Only shown when this is true at build time (a feature behind a switch). */
  when?: "calendarImport";
}

export const HELP_TOPICS: { id: HelpTopic; title: string; icon: "calendar" | "link" | "coins" | "star" | "lock" | "phone" }[] = [
  { id: "rota", title: msg("Shifts and rota"), icon: "calendar" },
  { id: "link", title: msg("Free Together links"), icon: "link" },
  { id: "costs", title: msg("Costs and budget"), icon: "coins" },
  { id: "pro", title: msg("Pro, cancelling and refunds"), icon: "star" },
  { id: "privacy", title: msg("Privacy and your data"), icon: "lock" },
  { id: "account", title: msg("Signing in and the app"), icon: "phone" },
];

export const HELP: HelpArticle[] = [
  {
    id: "rota-paint",
    topic: "rota",
    q: msg("How do I put in my shifts?"),
    // The picture of a week works out from its hours what a shift is (WCW-D166), so with it this can't say "never".
    a: WEEK_PICTURE
      ? msg("Open Calendar and tap Paint my days. Paint your shifts on the month in a few taps, or use Common rotas to fill the next 4 weeks from a pattern like 4 on 4 off. Only free or busy is shared with your space, never what you call the shift. A picture of the week counts shifts by their hours, and never says whose they are.")
      : msg("Open Calendar and tap Paint my days. Paint your shifts on the month in a few taps, or use Common rotas to fill the next 4 weeks from a pattern like 4 on 4 off. Only free or busy is shared with your space, never what the shift is."),
    words: msg("rota shift pattern work nights calendar paint"),
    link: { href: "/app/paint", label: msg("Paint my days") },
  },
  {
    id: "rota-changed",
    topic: "rota",
    q: msg("My rota changed. What do I do?"),
    a: msg("Paint over the days that changed. Everyone in the space sees your new free and busy times as soon as your phone is online, and plans already made stay as they are."),
    words: msg("rota shift swap change update"),
    link: { href: "/app/paint", label: msg("Paint my days") },
  },
  {
    id: "rota-import",
    topic: "rota",
    q: msg("Can I bring in my calendar or rota file?"),
    a: msg("Yes. Bring in a calendar file (.ics) from Google, Apple or Outlook, or a rota spreadsheet saved as .csv. You see a preview first, and only when you’re busy is kept, never what the entries are."),
    words: msg("import google apple outlook ics csv spreadsheet"),
    link: { href: "/app/import", label: msg("Bring in your calendar") },
    when: "calendarImport",
  },
  {
    id: "link-no-answer",
    topic: "link",
    q: msg("My partner hasn’t answered my link"),
    a: msg("Links get buried in busy chats. Open Free Together: while there’s no answer, Nudge them sends your link again in one tap. If you’ve only copied it so far, the button says Send the link. Each link shows the date it works until; after that, compare next week or start a fresh one."),
    words: msg("partner no reply answer waiting nudge resend expired"),
    link: { href: "/t", label: msg("Open Free Together") },
  },
  {
    id: "link-group",
    topic: "link",
    q: msg("Can a whole group answer one link?"),
    a: msg("Yes. If everyone taps the first link, each answer comes back as a link of its own: open them one after another on the phone you asked from and tap “Put the answers together”. Then send the joined link to everyone. Whoever answers the newest link is added to the answers already in it."),
    words: msg("group friends several people answers together"),
    link: { href: "/t", label: msg("Open Free Together") },
  },
  {
    id: "link-see",
    topic: "link",
    q: msg("What can someone with my link see?"),
    a: msg("Anyone with the link can see the names, free times, ideas and votes in it, nothing else. They don’t need the app or an account, and your times stay hidden from them until they add theirs."),
    words: msg("privacy link share who sees"),
  },
  {
    id: "costs-split",
    topic: "costs",
    q: msg("How do I split a bill?"),
    a: msg("Open the space, then Costs, and tap Add a cost. Under “Split the bill?” tap Split. If nobody else is in the space yet, type who with: a name is enough. Once it’s added, tap Share for a small receipt with the amounts and who pays whom."),
    words: msg("split bill share receipt owe pay back dinner restaurant"),
    link: { href: "/app/add?type=expense", label: msg("Add a cost") },
  },
  {
    id: "costs-category",
    topic: "costs",
    q: msg("How do I add my own budget category?"),
    a: msg("The budget is part of Pro. On the Budget page tap Add several, or add a cost, and then New category: one of your own or a usual one. The month’s total stays as it was. Under Edit you can rename it or take it out."),
    words: msg("budget category own new spending groceries"),
  },
  {
    id: "pro-what",
    topic: "pro",
    q: msg("What does Pro add, and who pays?"),
    a: msg("Pro is for one shared space, paid by one person who chooses to. Everyone in that space gets it, and the space has room for up to {pro} people. The Pro page shows every feature and the price before you pay."),
    words: msg("pro price plan upgrade pay"),
    link: { href: "/app/pro", label: msg("See Pro") },
  },
  {
    id: "pro-trial",
    topic: "pro",
    q: msg("Is there a free trial?"),
    a: msg("Every shared space can try Pro free, without a card. When the trial ends nothing is charged, and the space goes back to Free. Nobody is removed and nothing is deleted."),
    words: msg("trial free card"),
  },
  {
    id: "pro-cancel",
    topic: "pro",
    q: msg("How do I cancel Pro?"),
    a: msg("Open the space and tap Manage billing next to its Pro line; only the person who pays sees it. Pro stays on until the end of the period you paid for and isn’t charged again. Nobody is removed and nothing is deleted."),
    words: msg("cancel stop subscription renew billing unsubscribe"),
  },
  {
    id: "pro-refund",
    topic: "pro",
    q: msg("Can I get a refund?"),
    a: msg("In the EU you can withdraw within 14 days of buying, without a reason: email {mail}. We may keep a part for the days you already had Pro. After that, renewals aren’t refunded, so cancel before the renewal date. A charge taken twice or by mistake is always refunded in full."),
    words: msg("refund money back withdraw withdrawal charge"),
    link: { href: "/terms#refunds", label: msg("Refund rules") },
  },
  {
    id: "pro-lifetime",
    topic: "pro",
    q: msg("How does founding lifetime work?"),
    a: msg("One payment gives one shared space Pro for as long as WeCanWhen runs, with no renewals. It can’t be moved to another space. If you ask within 14 days and haven’t used the Pro features yet, we refund it in full."),
    words: msg("lifetime founding one payment"),
    link: { href: "/terms#lifetime", label: msg("Lifetime terms") },
  },
  {
    id: "privacy-who",
    topic: "privacy",
    q: msg("Who can see what I add?"),
    a: msg("Only the people in that space. Your personal space is yours alone. We never sell your data and we show no ads."),
    words: msg("privacy private see share data gdpr"),
    link: { href: "/privacy", label: msg("Privacy") },
  },
  {
    id: "privacy-download",
    topic: "privacy",
    q: msg("How do I download my data?"),
    a: msg("One space: open it, go to People, then Space settings, and tap Download this space. Everything in your account: in Settings, tap Download account data. Both are files other apps can read (JSON)."),
    words: msg("export download copy backup json gdpr data"),
  },
  {
    id: "privacy-delete",
    topic: "privacy",
    q: msg("How do I delete a space or my account?"),
    a: msg("A space: People, then Space settings, then Delete space. It’s deleted for everyone in it, so download it first if you might want it. Your account: in Settings, tap Delete my account. If you pay for Pro, cancel it in Manage billing first: while Pro is running, the space or account can’t be deleted."),
    words: msg("delete remove erase account space leave gdpr"),
  },
  {
    id: "account-code",
    topic: "account",
    q: msg("My sign-in code didn’t arrive"),
    a: msg("Wait a minute and check your spam or promotions folder. Codes expire, so if yours is old, ask for a new one and use only the newest code."),
    words: msg("sign in login code email otp"),
  },
  {
    id: "account-install",
    topic: "account",
    q: msg("How do I add WeCanWhen to my Home Screen?"),
    a: msg("It works like an app from your Home Screen, with no app store. The steps depend on your phone and browser."),
    words: msg("install home screen app iphone android"),
    link: { href: "/app/install", label: msg("Show me how") },
  },
];
