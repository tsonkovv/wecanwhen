/**
 * Voting from a link with no app and no account (WCW-153, WCW-D94). The /vote page
 * talks to two database functions with the public key and no session, so it never
 * loads the Supabase library or keeps a sign-in. The token rides in the #fragment,
 * which browsers never send to a server.
 */

export interface GuestOption { id: string; label: string; start?: number; end?: number; votes: number; names: string[] }
export interface GuestPoll {
  question: string;
  space: string;
  closesOn?: string;
  open: boolean;
  /** Votes stay hidden until the poll is decided or closed. */
  hidden: boolean;
  decided?: string;
  options: GuestOption[];
}

/** Votes from a link show in the app as `guest:<browser key>:<name>`; they never upload as members' votes. */
export const GUEST_PREFIX = "guest:";
export const isGuestVote = (id: string) => id.startsWith(GUEST_PREFIX);
export const guestVoteId = (key: string, name: string) => `${GUEST_PREFIX}${key}:${name}`;
export const guestVoteName = (id: string) => id.slice(id.indexOf(":", GUEST_PREFIX.length) + 1);

export const TOKEN = /^[A-Za-z0-9_-]{16,64}$/;
/** `prefix` = the sharer's language ("/cs"), so the link preview is in it (WCW-211). */
export const voteLink = (origin: string, token: string, prefix = "") => `${origin}${prefix}/vote#${token}`;

export function rpcRequest(cfg: { url: string; key: string }, fn: "guest_poll" | "guest_poll_vote", args: Record<string, unknown>): { url: string; init: RequestInit } {
  const headers: Record<string, string> = { "Content-Type": "application/json", apikey: cfg.key };
  // Legacy anon keys are JWTs and also go in Authorization; new publishable keys must not.
  if (cfg.key.startsWith("eyJ")) headers.Authorization = `Bearer ${cfg.key}`;
  return {
    url: `${cfg.url}/rest/v1/rpc/${fn}`,
    init: { method: "POST", headers, body: JSON.stringify(args), credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" },
  };
}

const str = (v: unknown) => (typeof v === "string" ? v : "");
const time = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? Date.parse(v) : undefined);

/** The database's answer, checked field by field. Null for an unknown or turned-off link. */
export function parseGuestPoll(raw: unknown): GuestPoll | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!str(r.question) || !Array.isArray(r.options)) return null;
  const options: GuestOption[] = r.options.flatMap((o): GuestOption[] => {
    if (!o || typeof o !== "object") return [];
    const x = o as Record<string, unknown>;
    if (!str(x.id) || !str(x.label)) return [];
    const start = time(x.start), end = time(x.end);
    return [{
      id: str(x.id), label: str(x.label), votes: typeof x.votes === "number" ? x.votes : 0,
      names: Array.isArray(x.names) ? x.names.filter((n): n is string => typeof n === "string") : [],
      ...(start !== undefined && end !== undefined ? { start, end } : {}),
    }];
  });
  return {
    question: str(r.question), space: str(r.space), open: r.open === true, hidden: r.hidden === true, options,
    ...(str(r.closes_on) ? { closesOn: str(r.closes_on) } : {}),
    ...(str(r.decided) ? { decided: str(r.decided) } : {}),
  };
}

/** Clean a typed name the way the database does: one space between words, at most 40 characters. */
export const cleanGuestName = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 40);
