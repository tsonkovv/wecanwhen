/**
 * The addresses a free-time link can have (WCW-263). Messengers read only the address, never what is after the #, so
 * what the preview in the chat says is in the address: the kind of question, nothing about who or when. All of them are
 * the same page, and links sent before this (/t, /cs/t) go on working.
 * No framework imports.
 */
export const LINK_KINDS = ["days", "weekends", "result"] as const;
/** `days`: not this week (two weeks, or a week to come), `weekends`: the next four, `result`: somebody answered. */
export type LinkKind = (typeof LINK_KINDS)[number];

export const togetherPath = (kind: LinkKind | null): string => (kind ? `/t/${kind}` : "/t");
const PATH = new RegExp(`^(?:/(?:cs|pl|uk|bg))?/t(?:/(?:${LINK_KINDS.join("|")}))?/?$`);
export const isTogetherPath = (pathname: string): boolean => PATH.test(pathname);
