/**
 * Words on the mini receipt and next to it (WCW-228), kept apart from the drawing so they can be
 * tested. The picture goes to other people, so its sender is their name, or "Me" until they have
 * one, never "You". With initials only, nobody's name leaves the phone.
 */
import { splitWays } from "./counts";
import type { Bill } from "./domain/bill";
import { tagged } from "./domain/channels";
import type { FaceHue } from "./domain/faceHue";
import { formatMoney } from "./domain/money";
import { formatLocale, tr, trc } from "./i18n";
import { shownName } from "./pollCardText";

export type BillPeople = Record<string, { id: string; name: string; avatar?: string; hue?: FaceHue } | undefined>;

export const nameOn = (people: BillPeople, id: string, initialsOnly: boolean) => (people[id]?.name ? shownName(people[id].name, initialsOnly) : trc("person", "Me"));
export const billAmount = (bill: Bill, minor: number) => formatMoney({ amountMinor: minor, currency: bill.currency }, formatLocale());
const split = (bill: Bill) => (bill.ways > 1 ? splitWays(bill.ways) : "");

/** Under the title: "Robin paid · split 2 ways", or what a whole space's receipt is for. */
export function billLine(bill: Bill, people: BillPeople, initialsOnly = false): string {
  if (!bill.paidBy) return tr("This makes us even");
  const who = people[bill.paidBy]?.name ? tr("{name} paid", { name: nameOn(people, bill.paidBy, initialsOnly) }) : "";
  return [who, split(bill)].filter(Boolean).join(" · ");
}

/** The ways to write a name when there is little room, longest first: "Mira Dvořáková", "Mira D.", "Mira". */
export function shorterNames(name: string): string[] {
  const words = name.trim().split(/\s+/);
  return words.length < 2 ? [name] : [name, `${words[0]} ${[...words[words.length - 1]][0]}.`, words[0]];
}

/** Each person's part as it reads on the receipt. */
export const shownParts = (bill: Bill, people: BillPeople, initialsOnly = false) =>
  bill.rows.map((r) => ({ from: nameOn(people, r.from, initialsOnly), to: nameOn(people, r.to, initialsOnly), amount: billAmount(bill, r.amountMinor) }));

/** What goes to whoever paid, in one amount for a small space. */
export function goesTo(bill: Bill): string {
  const [first, ...more] = bill.rows;
  if (!more.length) return billAmount(bill, first.amountMinor);
  return more.every((r) => r.amountMinor === first.amountMinor)
    ? tr("{amount} each", { amount: billAmount(bill, first.amountMinor) })
    : tr("{amount} in all", { amount: billAmount(bill, bill.rows.reduce((n, r) => n + r.amountMinor, 0)) });
}

const what = (bill: Bill, sep: string) => (bill.totalMinor === undefined ? bill.title : `${bill.title}${sep} ${billAmount(bill, bill.totalMinor)}`);

/**
 * The text that goes with the picture into the chat: no names, the picture has them. The link is
 * tagged so a friend who taps it is counted as arriving from a card (WCW-079).
 */
export function billShareText(bill: Bill): string {
  const more = bill.paidBy ? split(bill) : "";
  return [`${what(bill, ":")}${more ? `, ${more}` : ""}.`, bill.paidBy ? "" : `${tr("This makes us even")}.`, tagged("wecanwhen.app", "/", "card")].filter(Boolean).join(" ");
}

/** The whole receipt, read out. */
export const billAlt = (bill: Bill, people: BillPeople, initialsOnly = false) =>
  tr("Receipt: {what}. {parts}.", { what: what(bill, ","), parts: shownParts(bill, people, initialsOnly).map((p) => tr("{from} to {to} {amount}", p)).join(", ") });
