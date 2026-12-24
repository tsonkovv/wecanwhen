import type { IconName } from "@/components/Icon";
import { fmtFarDate } from "./dates";
import { daysTo, leadFor, type About } from "./domain/remind";
import { tr, trc, trn } from "./i18n";
import { msg } from "./i18n/msg";
import { repeatText } from "./repeatText";

/** Long-term reminders (WCW-224) in words and pictures: topics, ideas, and how a date is said. */
type Hue = "purple" | "green" | "orange" | "blue" | "yellow" | "pink";
export const ABOUT_LOOK: Record<About, { label: string; icon: IconName; hue: Hue }> = {
  car: { label: msg("Car"), icon: "car", hue: "blue" },
  health: { label: msg("Health"), icon: "health", hue: "pink" },
  home: { label: msg("Home"), icon: "home", hue: "green" },
  papers: { label: msg("Papers"), icon: "idCard", hue: "purple" },
  money: { label: msg("Money"), icon: "wallet", hue: "yellow" },
  pets: { label: msg("Pets"), icon: "paw", hue: "orange" },
  people: { label: msg("People"), icon: "gift", hue: "pink" },
};
/** A topic's name. "Home" the place, not the Home Screen. */
export const aboutText = (about: About): string => (about === "home" ? trc("space", "Home") : tr(ABOUT_LOOK[about].label));
/** Nothing we recognise: the label on a string. */
export const PLAIN_LOOK: { icon: IconName; hue: Hue } = { icon: "tag", hue: "purple" };
export const lookOf = (about: About | undefined) => (about ? ABOUT_LOOK[about] : PLAIN_LOOK);

export interface ReminderIdea {
  id: string;
  about: About;
  title: string;
  /** Every how many months; 0 = once. */
  months: number;
  /** Shows up this many days before; left out = the usual for its rhythm. */
  days?: number;
  /** A check-up counts from the last one, insurance from its date. */
  fromDone?: boolean;
  /** A usual day of the year, "MM-DD": winter tyres. Only a suggestion, the date stays open to change. */
  on?: string;
}
/** What people put off or forget, by topic. The first of each topic is the one most people have. */
export const REMINDER_IDEAS: ReminderIdea[] = [
  { id: "car-insurance", about: "car", title: msg("Car insurance"), months: 12 },
  { id: "inspection", about: "car", title: msg("Vehicle inspection"), months: 24 },
  { id: "car-service", about: "car", title: msg("Car service"), months: 12, days: 14, fromDone: true },
  { id: "winter-tyres", about: "car", title: msg("Winter tyres"), months: 12, days: 14, on: "11-01" },
  { id: "summer-tyres", about: "car", title: msg("Summer tyres"), months: 12, days: 14, on: "04-01" },
  { id: "vignette", about: "car", title: msg("Motorway vignette"), months: 12, days: 7 },
  { id: "check-up", about: "health", title: msg("Yearly check-up"), months: 12, fromDone: true },
  { id: "dentist", about: "health", title: msg("Dentist"), months: 6, days: 14, fromDone: true },
  { id: "eye-test", about: "health", title: msg("Eye test"), months: 24, days: 14, fromDone: true },
  { id: "flu-shot", about: "health", title: msg("Flu shot"), months: 12, days: 14, on: "10-01" },
  { id: "boiler", about: "home", title: msg("Boiler service"), months: 12, fromDone: true },
  { id: "home-insurance", about: "home", title: msg("Home insurance"), months: 12 },
  { id: "smoke-alarm", about: "home", title: msg("Test the smoke alarm"), months: 6, days: 0, fromDone: true },
  { id: "water-filter", about: "home", title: msg("Change the water filter"), months: 3, days: 3, fromDone: true },
  { id: "chimney", about: "home", title: msg("Chimney check"), months: 12, fromDone: true },
  { id: "passport", about: "papers", title: msg("Renew the passport"), months: 0, days: 180 },
  { id: "id-card", about: "papers", title: msg("Renew the ID card"), months: 0, days: 90 },
  { id: "driving-licence", about: "papers", title: msg("Renew the driving licence"), months: 0, days: 90 },
  { id: "residence-permit", about: "papers", title: msg("Renew the residence permit"), months: 0, days: 90 },
  { id: "tax-return", about: "money", title: msg("Tax return"), months: 12, days: 60 },
  { id: "phone-contract", about: "money", title: msg("Phone contract ends"), months: 0, days: 60 },
  { id: "free-trial", about: "money", title: msg("Free trial ends"), months: 0, days: 3 },
  { id: "subscription", about: "money", title: msg("Yearly subscription renews"), months: 12, days: 14 },
  { id: "warranty", about: "money", title: msg("Warranty ends"), months: 0, days: 30 },
  { id: "pet-vaccine", about: "pets", title: msg("Pet vaccination"), months: 12, days: 14 },
  { id: "ticks", about: "pets", title: msg("Tick and flea treatment"), months: 3, days: 3, fromDone: true },
  { id: "vet", about: "pets", title: msg("Vet check-up"), months: 12, days: 14, fromDone: true },
  { id: "birthday", about: "people", title: msg("Someone’s birthday"), months: 12, days: 7 },
  { id: "anniversary", about: "people", title: msg("Anniversary"), months: 12, days: 14 },
];
/** One from each topic most people share, for where only a few fit. */
export const FIRST_IDEAS = ["car-insurance", "check-up", "passport", "dentist", "inspection", "boiler", "birthday", "home-insurance", "tax-return", "pet-vaccine"];
export const ideaById = (id: string | undefined) => REMINDER_IDEAS.find((i) => i.id === id);
export const ideaLead = (i: ReminderIdea) => i.days ?? leadFor(i.months);

const same = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();
/** Ideas that aren't on the list yet, in any of the words they could have been added with. */
export const openIdeas = (have: string[], ideas = REMINDER_IDEAS) => ideas.filter((i) => !have.some((t) => same(t, tr(i.title)) || same(t, i.title)));

/** "Once", "Every 6 months", "Every year". */
export const everyText = (months: number) => (months ? repeatText({ every: "month", interval: months }) : tr("Once"));

/** How early it shows up, as a choice: "A month before". */
export function leadText(days: number): string {
  if (days === 0) return tr("On the day");
  if (days === 7) return tr("A week before");
  if (days === 14) return tr("2 weeks before");
  if (days % 30 === 0) return days === 30 ? tr("A month before") : trn(days / 30, "{n} month before", "{n} months before");
  return trn(days, "{n} day before", "{n} days before");
}

/** How far away its day is: "in 12 days", "in 5 months". "" once it is past: the row says "Overdue" then. */
export function awayText(due: string, today: string): string {
  const n = daysTo(today, due);
  if (n < 0) return "";
  if (n === 0) return tr("today");
  if (n === 1) return tr("tomorrow");
  if (n <= 45) return trn(n, "in {n} day", "in {n} days");
  const months = Math.round(n / 30.44);
  return months < 23 ? trn(months, "in {n} month", "in {n} months") : trn(Math.round(months / 12), "in {n} year", "in {n} years");
}

/** A row's date: "in 12 days · 5 Jan", two parts so a narrow phone breaks the line between them. */
export const upText = (due: string | undefined, today: string) => (due ? [awayText(due, today), fmtFarDate(due, today)].filter(Boolean).join(" · ") : "");
