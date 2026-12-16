import { tr, trc } from "./i18n";

/**
 * A space's name as shown (review 2026-12-16). Setup names a space after its
 * kind in the language of the moment, so a space made while the app spoke
 * English is called "Personal" or "Couple" and read "pro Couple" in a Czech
 * sentence. Shown names that are still that English default follow the app's
 * language; any name someone chose stays exactly as typed. Display only: the
 * stored name, renames and invites keep the real name.
 */
const DEFAULTS: Record<string, string> = {
  personal: "Personal",
  couple: "Couple",
  household: "Home",
  friends: "Friends",
  family: "Family",
};

export function spaceLabel(sp: { name: string; kind: string }): string {
  if (DEFAULTS[sp.kind] !== sp.name) return sp.name;
  switch (sp.kind) {
    case "personal": return tr("Personal");
    case "couple": return tr("Couple");
    case "household": return trc("space", "Home");
    case "friends": return tr("Friends");
    case "family": return tr("Family");
    default: return sp.name;
  }
}
