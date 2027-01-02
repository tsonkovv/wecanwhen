/**
 * Keys of the drawn profile characters (WCW-107, WCW-218). The art is in
 * ../avatars.ts; the database stores only one of these keys (or nothing).
 * Order is the picker's order. Never rename a key: it is stored data.
 */
export const FREE_AVATAR_IDS = ["fox", "bear", "owl", "hare", "cat", "frog", "hedgehog", "sheep", "otter", "badger", "dog", "goose", "raccoon", "mouse", "rooster", "tortoise"] as const;
/**
 * Night prints: picking one needs Pro in any space you are in (WCW-D132). Keep the list
 * equal to private.pro_avatars() in the database, which has the last word (avatars.test.ts checks).
 */
export const PRO_AVATAR_IDS = ["stag", "wolf", "moth", "lynx", "raven", "tiger", "whale", "peacock", "koi", "swan"] as const;
export const AVATAR_IDS = [...FREE_AVATAR_IDS, ...PRO_AVATAR_IDS] as const;
export type AvatarId = (typeof AVATAR_IDS)[number];

/** Keep only a key this app knows; anything else (newer app, tampered, junk) means no avatar. */
export const cleanAvatar = (id: unknown): AvatarId | undefined =>
  typeof id === "string" && (AVATAR_IDS as readonly string[]).includes(id) ? (id as AvatarId) : undefined;

/** This picture is one of the Pro night prints. */
export const isProAvatar = (id: string | null | undefined): boolean => !!id && (PRO_AVATAR_IDS as readonly string[]).includes(id);
