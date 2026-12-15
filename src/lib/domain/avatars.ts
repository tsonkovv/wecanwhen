/**
 * Keys of the drawn profile characters (WCW-107, WCW-D85). The art is in
 * ../avatars.ts; the database stores only one of these keys (or nothing).
 * Order is the picker's order. Never rename a key: it is stored data.
 */
export const AVATAR_IDS = ["fox", "bear", "owl", "raccoon", "hedgehog", "otter", "sheep", "badger", "frog", "cat"] as const;
export type AvatarId = (typeof AVATAR_IDS)[number];

/** Keep only a key this app knows; anything else (newer app, tampered, junk) means no avatar. */
export const cleanAvatar = (id: unknown): AvatarId | undefined =>
  typeof id === "string" && (AVATAR_IDS as readonly string[]).includes(id) ? (id as AvatarId) : undefined;
