/**
 * The database names an account after its email's local part when sign-in sent no
 * name (core_schema handle_new_user: "tsonkov" for tsonkov@…). That is not a name
 * anyone chose, so the app never shows it as one: a name typed on this device wins,
 * otherwise there is no name ("Good morning." rather than "Good morning, tsonkov.").
 */
export function isEmailName(name: string | null | undefined, email: string | null | undefined): boolean {
  // Exact match only: the fallback is the local part as stored (lower case), while
  // someone who types their name usually capitalises it ("Robin" for robin@…).
  const local = email?.split("@")[0]?.trim();
  return !!local && !!name && name.trim() === local;
}

/** The profile name to keep after a download: the server's, unless it is only the email's local part. */
export function pickProfileName(server: string | null | undefined, local: string, email: string | null | undefined): { name: string; push: boolean } {
  const mine = isEmailName(local, email) ? "" : local.trim();
  if (server == null) return { name: mine, push: false };
  if (!isEmailName(server, email)) return { name: server, push: false };
  // Server has only the email fallback: keep a real name from this device and send it up.
  return { name: mine, push: !!mine };
}
