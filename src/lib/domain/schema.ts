/**
 * On-device data schema versions and migrations (no framework imports).
 *
 * Rules (see engineering/RELEASE-WORKFLOW.md, "Data safety"):
 *  - Bump CURRENT_SCHEMA only with a migration from the previous version.
 *  - Migrations are additive: add fields with defaults, never delete or rename
 *    user data in the same release. Unknown fields are always kept, so an older
 *    release (after a rollback) can still read and save newer data.
 *  - The caller keeps a backup of the raw data before saving a migrated copy.
 */
export const CURRENT_SCHEMA = 1;

type Raw = Record<string, unknown> & { v?: unknown };

/** migrations[n] upgrades data from schema n to n + 1. */
export const migrations: Record<number, (data: Raw) => Raw> = {
  // 1: (d) => ({ ...d, v: 2, newList: d.newList ?? [] }),
};

export type MigrationResult =
  | { status: "current" | "migrated"; from: number; data: Raw }
  | { status: "newer"; from: number; data: Raw } // written by a newer release (e.g. after a rollback): use as-is, never downgrade
  | { status: "invalid"; from: number; data: null };

export function migrate(input: unknown, table: Record<number, (data: Raw) => Raw> = migrations, current = CURRENT_SCHEMA): MigrationResult {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { status: "invalid", from: 0, data: null };
  let data = input as Raw;
  const from = typeof data.v === "number" && Number.isInteger(data.v) && data.v >= 1 ? data.v : 0;
  if (from === 0) return { status: "invalid", from, data: null };
  if (from > current) return { status: "newer", from, data };
  for (let v = from; v < current; v++) {
    const step = table[v];
    if (!step) throw new Error(`no migration from schema ${v} to ${v + 1}`);
    const next = step({ ...data });
    if (next.v !== v + 1) throw new Error(`migration ${v} must set v to ${v + 1}`);
    data = { ...data, ...next }; // keep fields a migration did not mention
  }
  return { status: from === current ? "current" : "migrated", from, data };
}
