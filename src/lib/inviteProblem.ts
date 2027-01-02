/**
 * Why a link to a space can't be made or doesn't open (WCW-257). The server says it in English, and people read it in
 * their own language. What isn't known here stays as the server wrote it.
 */
import { tr } from "./i18n";

/** Used, too old or never there: only a new link helps. */
export const isDeadLink = (message: string): boolean => /^This invite link (is invalid or has expired|has already been used)/.test(message);

export function inviteProblem(message: string): string {
  if (isDeadLink(message)) return `${tr("This link no longer works")}. ${tr("Ask the person who invited you for a new link.")}`;
  if (/^This space is archived/.test(message)) return tr("This space is archived.");
  if (/^This space is full.* on Free/.test(message)) return `${tr("This space is full on Free")}.`;
  return message;
}
