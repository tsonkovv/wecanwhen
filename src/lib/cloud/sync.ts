"use client";
/**
 * Multi-device sync (WCW-009). The device stays the working copy (fast,
 * offline). Every local action is turned into operations in a persisted
 * outbox, uploaded in order when online, and the device then pulls the
 * spaces it belongs to. Realtime changes from other members trigger a pull.
 * Row-level security in the database decides what each account may see/do.
 */
import { useSyncExternalStore } from "react";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { cloud } from "./client";
import { emptyState, getState, onLocalChange, replaceState, type State } from "../store";
import { COLLECTIONS, diffState, enqueue, mergePending, opKey, remapSpace, sortForFlush, type ItemKind, type Op } from "./diff";
import {
  availabilityRow, eventRow, expenseArgs, isUuid, LOCAL_ME, noteRow, othersWithAccount, pollRows, rowsToLocal, settlementRow, shopRow, taskRow,
  type CloudRows, type MeMap,
} from "./mapping";

/* ---------------- status ---------------- */

export interface SyncStatus {
  phase: "off" | "syncing" | "synced" | "offline" | "error";
  pending: number;
  lastSync?: number;
  error?: string;
}
let status: SyncStatus = { phase: "off", pending: 0 };
const statusListeners = new Set<() => void>();
function setStatus(p: Partial<SyncStatus>) {
  status = { ...status, ...p, pending: queue.length };
  statusListeners.forEach((l) => l());
}
export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(
    (cb) => { statusListeners.add(cb); return () => statusListeners.delete(cb); },
    () => status,
    () => status,
  );
}

/* ---------------- outbox ---------------- */

const QKEY = "wcw-outbox-v1";
let queue: Op[] = [];
function loadQueue(): Op[] {
  try { return JSON.parse(localStorage.getItem(QKEY) ?? "[]") as Op[]; } catch { return []; }
}
function saveQueue() {
  try { localStorage.setItem(QKEY, JSON.stringify(queue)); } catch {}
  setStatus({});
}

let userId: string | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let running: Promise<void> | null = null;
let rerun = false;
let wired = false;
let channel: { unsubscribe: () => unknown } | null = null;

class NetworkError extends Error {}

function wire() {
  if (wired || typeof window === "undefined") return;
  wired = true;
  queue = loadQueue();
  onLocalChange((prev, next) => {
    if (!next.cloud) return;
    const ops = diffState(prev, next);
    if (!ops.length) return;
    queue = enqueue(queue, ops);
    saveQueue();
    schedule(300);
  });
  window.addEventListener("online", () => schedule(0));
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && schedule(0));
  setInterval(() => schedule(0), 60_000);
}

export function schedule(delay = 0) {
  if (!userId) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { timer = null; void syncNow(); }, delay);
}

/** Runs one upload + download cycle (serialized). */
export async function syncNow(): Promise<void> {
  if (running) { rerun = true; return running; }
  running = (async () => {
    do {
      rerun = false;
      await cycle();
    } while (rerun);
  })().finally(() => { running = null; });
  return running;
}

async function cycle() {
  const c = await cloud()?.catch(() => null);
  if (!c || !userId) return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return setStatus({ phase: "offline" });
  setStatus({ phase: "syncing" });
  try {
    const err = await flush(c);
    await pull(c);
    setStatus({ phase: err ? "error" : "synced", lastSync: Date.now(), error: err });
  } catch (e) {
    if (e instanceof NetworkError) setStatus({ phase: "offline" });
    else setStatus({ phase: "error", error: e instanceof Error ? e.message : "Sync failed" });
  }
}

/* ---------------- session lifecycle ---------------- */

/** Called whenever the account session changes (see CloudSync). */
export async function onSession(session: Session | null) {
  wire();
  if (!session) {
    if (userId) await stop();
    return;
  }
  if (userId === session.user.id) return;
  userId = session.user.id;
  const c = await cloud()?.catch(() => null);
  if (!c) return;
  try {
    await link(c, session.user.id);
  } catch (e) {
    setStatus({ phase: e instanceof NetworkError ? "offline" : "error", error: e instanceof Error ? e.message : undefined });
  }
  channel?.unsubscribe();
  channel = c.channel(`wcw-sync-${session.user.id}`)
    .on("postgres_changes", { event: "*", schema: "public" }, () => schedule(800))
    .subscribe();
  await syncNow();
}

async function stop() {
  userId = null;
  channel?.unsubscribe();
  channel = null;
  // Signed out: remove the account's data from this device unless changes are still waiting to upload.
  if (queue.length === 0 && getState().cloud) replaceState(emptyState());
  setStatus({ phase: "off" });
}

async function link(c: SupabaseClient, uid: string) {
  const s = getState();
  if (s.cloud?.userId === uid) return;
  if (s.cloud && s.cloud.userId !== uid) {
    // Another account was used on this device: its data lives in that account.
    queue = [];
    saveQueue();
    replaceState({ ...emptyState(), cloud: { userId: uid, me: {} } });
    return;
  }
  if (!s.profile.onboarded || s.spaces.length === 0) {
    replaceState({ ...s, cloud: { userId: uid, me: {} } });
    return;
  }
  // First sign-in with data made on this device: upload it into the account.
  const { data, error } = await c.from("spaces").select("id").eq("kind", "personal").eq("owner_id", uid).maybeSingle();
  if (error) throw toError(error);
  let local = normalizeIds(s);
  const localPersonal = local.spaces.find((x) => x.kind === "personal");
  if (data?.id && localPersonal) local = { ...local, ...remapSpace(local, localPersonal.id, data.id) };
  queue = enqueue(queue, diffState(emptyState(), local));
  saveQueue();
  replaceState({ ...local, cloud: { userId: uid, me: {} } });
}

/** Demo data uses readable ids ("demo-jamie"); the database needs UUIDs. */
export function normalizeIds(s: State): State {
  const map = new Map<string, string>();
  const visit = (id: string) => { if (id !== LOCAL_ME && !isUuid(id) && !map.has(id)) map.set(id, crypto.randomUUID()); };
  for (const sp of s.spaces) { visit(sp.id); sp.members.forEach((m) => visit(m.id)); }
  for (const key of Object.values(COLLECTIONS)) for (const x of s[key] as { id: string }[]) visit(x.id);
  for (const p of s.polls) p.options.forEach((o) => visit(o.id));
  if (map.size === 0) return s;
  const walk = (v: unknown): unknown =>
    typeof v === "string" ? map.get(v) ?? v : Array.isArray(v) ? v.map(walk) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)])) : v;
  return walk(s) as State;
}

/* ---------------- upload ---------------- */

function toError(e: { message?: string; code?: string } | null): Error {
  const msg = e?.message ?? "Request failed";
  if (!e?.code && /fetch|network|load failed/i.test(msg)) return new NetworkError(msg);
  return new Error(msg);
}

const TABLE: Record<ItemKind, string> = {
  event: "events", availability: "availability", task: "tasks", shopping: "shopping_items", note: "notes",
  poll: "polls", expense: "expenses", settlement: "settlements",
};

/** Uploads the outbox. Returns a message if some changes were refused (they are dropped and the cloud copy wins). */
async function flush(c: SupabaseClient): Promise<string | undefined> {
  let refused: string | undefined;
  const tried = new Set<Op>();
  for (;;) {
    // re-read every step: creating a space rewrites the queued ops that belong to it
    const op = sortForFlush(queue).find((o) => !tried.has(o));
    if (!op) break;
    tried.add(op);
    try {
      await apply(c, op);
    } catch (e) {
      if (e instanceof NetworkError) throw e;
      refused = e instanceof Error ? e.message : "A change could not be saved";
    }
    // drop it unless a newer change to the same row arrived meanwhile
    queue = queue.filter((q) => !(opKey(q) === opKey(op) && q.op === op.op));
    saveQueue();
  }
  return refused;
}

const check = <T extends { error: { message?: string; code?: string } | null }>(r: T): T => {
  if (r.error) throw toError(r.error);
  return r;
};

async function apply(c: SupabaseClient, op: Op) {
  const s = getState();
  const me: MeMap = s.cloud?.me ?? {};
  if (op.kind === "profile") {
    check(await c.from("profiles").update({ display_name: s.profile.name.slice(0, 60), currency: s.profile.currency }).eq("id", userId!));
    check(await c.from("space_members").update({ display_name: s.profile.name.slice(0, 60) }).eq("user_id", userId!));
    return;
  }
  if (op.kind === "space") {
    if (op.op === "del") {
      const { data } = check(await c.from("spaces").delete().eq("id", op.id).select("id"));
      if (!data?.length) check(await c.from("space_members").delete().eq("space_id", op.id).eq("user_id", userId!)); // not the owner: leave
      return;
    }
    const sp = s.spaces.find((x) => x.id === op.id);
    if (!sp) return;
    const { data } = check(await c.from("spaces").update({ name: sp.name.slice(0, 60) }).eq("id", sp.id).select("id"));
    if (data?.length || sp.kind === "personal") return;
    const created = check(await c.rpc("create_space", { p_name: sp.name.slice(0, 60), p_kind: sp.kind, p_people: [] }));
    const newId = created.data as string;
    const mine = check(await c.from("space_members").select("id").eq("space_id", newId).eq("user_id", userId!).single());
    const cur = getState();
    replaceState({
      ...cur,
      ...remapSpace(cur, sp.id, newId),
      activeSpaceId: cur.activeSpaceId === sp.id ? newId : cur.activeSpaceId,
      cloud: { userId: userId!, me: { ...(cur.cloud?.me ?? {}), [newId]: (mine.data as { id: string }).id } },
    });
    queue = queue.map((q) => (q.spaceId === sp.id ? { ...q, spaceId: newId } : q));
    return;
  }
  if (op.kind === "member") {
    if (op.op === "del") { check(await c.from("space_members").delete().eq("id", op.id)); return; }
    const m = s.spaces.find((x) => x.id === op.spaceId)?.members.find((x) => x.id === op.id);
    if (!m || !op.spaceId) return;
    const { data } = check(await c.from("space_members").update({ display_name: m.name.slice(0, 60) }).eq("id", m.id).select("id"));
    if (!data?.length) check(await c.from("space_members").insert({ id: m.id, space_id: op.spaceId, display_name: m.name.slice(0, 60) }));
    return;
  }
  const table = TABLE[op.kind];
  if (op.op === "del") { check(await c.from(table).delete().eq("id", op.id)); return; }
  const item = (s[COLLECTIONS[op.kind]] as { id: string }[]).find((x) => x.id === op.id);
  if (!item) return;
  switch (op.kind) {
    case "event": check(await c.from(table).upsert(eventRow(item as never))); break;
    case "availability": check(await c.from(table).upsert(availabilityRow(item as never, me))); break;
    case "task": {
      const row = taskRow(item as never, me);
      const r = await c.from(table).upsert(row);
      // Database without the repeat column yet (migration not applied): keep the task, upload it as a plain one.
      if (r.error && row.repeat && /repeat/.test(r.error.message ?? "")) {
        const { repeat: _r, ...plain } = row;
        void _r;
        check(await c.from(table).upsert(plain));
      } else check(r);
      break;
    }
    case "shopping": check(await c.from(table).upsert(shopRow(item as never))); break;
    case "note": check(await c.from(table).upsert(noteRow(item as never))); break;
    case "settlement": check(await c.from(table).upsert(settlementRow(item as never, me))); break;
    case "expense": check(await c.rpc("save_expense", expenseArgs(item as never, me))); break;
    case "poll": {
      const { poll, options, votes: allVotes } = pollRows(item as never, me);
      // other account-holders' votes are theirs to change (QA-03): never send or remove them
      const theirs = othersWithAccount(s.spaces.find((x) => x.id === poll.space_id));
      const votes = allVotes.filter((v) => !theirs.has(v.member_id));
      check(await c.from("polls").upsert({ ...poll, confirmed_option_id: null, event_id: null }, { ignoreDuplicates: true }));
      if (options.length) check(await c.from("poll_options").upsert(options));
      check(await c.from("polls").update({ question: poll.question, closes_on: poll.closes_on, confirmed_option_id: poll.confirmed_option_id, event_id: poll.event_id }).eq("id", poll.id));
      const ids = options.map((o) => o.id);
      if (!ids.length) break;
      const existing = check(await c.from("poll_votes").select("option_id, member_id").in("option_id", ids)).data as { option_id: string; member_id: string }[];
      const want = new Set(votes.map((v) => `${v.option_id}|${v.member_id}`));
      for (const v of existing ?? []) {
        if (!theirs.has(v.member_id) && !want.has(`${v.option_id}|${v.member_id}`)) check(await c.from("poll_votes").delete().eq("option_id", v.option_id).eq("member_id", v.member_id));
      }
      if (votes.length) check(await c.from("poll_votes").upsert(votes, { ignoreDuplicates: true }));
      break;
    }
  }
}

/* ---------------- download ---------------- */

async function all<T>(c: SupabaseClient, table: string, cols = "*", since?: { col: string; iso: string }, orderBy = "id"): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    let q = c.from(table).select(cols).order(orderBy).range(from, from + 999);
    if (since) q = q.gt(since.col, since.iso);
    const { data, error } = await q;
    if (error) throw toError(error);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) return out;
  }
}

async function pull(c: SupabaseClient) {
  const uid = userId;
  if (!uid) return;
  const recent = { col: "ends_at", iso: new Date(Date.now() - 90 * 86_400_000).toISOString() };
  const [profile, spaces, members, events, availability, tasks, shopping, notes, polls, pollOptions, pollVotes, expenses, shares, settlements] = await Promise.all([
    c.from("profiles").select("id, display_name, currency").eq("id", uid).maybeSingle().then((r) => { if (r.error) throw toError(r.error); return r.data; }),
    all(c, "spaces", "id, name, kind, owner_id, created_at"),
    all(c, "space_members", "id, space_id, user_id, display_name, role"),
    all(c, "events"),
    all(c, "availability", "*", recent),
    all(c, "tasks"),
    all(c, "shopping_items"),
    all(c, "notes"),
    all(c, "polls"),
    all(c, "poll_options"),
    all(c, "poll_votes", "space_id, option_id, member_id", undefined, "option_id"),
    all(c, "expenses"),
    all(c, "expense_shares", "space_id, expense_id, member_id, amount_minor", undefined, "expense_id"),
    all(c, "settlements"),
  ]);
  if (uid !== userId) return; // signed out meanwhile
  const rows = { profile, spaces, members, events, availability, tasks, shopping, notes, polls, pollOptions, pollVotes, expenses, shares, settlements } as CloudRows;
  const { data, me, profile: p } = rowsToLocal(rows, uid);
  const cur = getState();
  const merged = mergePending(data, cur, queue);
  const profilePending = queue.some((q) => q.kind === "profile");
  replaceState({
    ...cur,
    ...merged,
    profile: {
      ...cur.profile,
      onboarded: true,
      name: profilePending || !p ? cur.profile.name || p?.name || "" : p.name,
      currency: profilePending || !p ? cur.profile.currency : p.currency,
    },
    activeSpaceId: cur.activeSpaceId && merged.spaces.some((x) => x.id === cur.activeSpaceId) ? cur.activeSpaceId : null,
    cloud: { userId: uid, me: { ...(cur.cloud?.me ?? {}), ...me } },
  });
}

/* ---------------- invitations ---------------- */

export class InviteError extends Error {}

/** Creates a one-time invite link (7 days). For a named person, they take over that name and history. */
export async function createInviteLink(spaceId: string, memberId?: string): Promise<string> {
  const c = await cloud()?.catch(() => null);
  if (!c || !userId) throw new InviteError("Sign in to invite people.");
  await syncNow();
  if (queue.some((q) => q.spaceId === spaceId || (q.kind === "space" && q.id === spaceId))) throw new InviteError("This space is still syncing. Try again when you’re online.");
  const sp = getState().spaces.find((x) => x.id === spaceId);
  if (!sp) throw new InviteError("This space is no longer available.");
  const { data, error } = await c.rpc("create_invitation", { p_space: sp.id, p_member: memberId && memberId !== LOCAL_ME ? memberId : null });
  if (error) throw new InviteError(error.message);
  return `${window.location.origin}/app/join#t=${encodeURIComponent(data as string)}`;
}

/** Joins the space for an invite token. Returns the space id. */
export async function claimInvite(token: string): Promise<string> {
  const c = await cloud()?.catch(() => null);
  if (!c || !userId) throw new InviteError("Sign in first.");
  await syncNow(); // uploads the name you just entered
  const { data, error } = await c.rpc("claim_invitation", { p_token: token });
  if (error) throw new InviteError(error.message);
  await syncNow();
  return data as string;
}

export const _test = { normalizeIds };

/**
 * Forgets every change waiting to upload. Only for after the account itself
 * was deleted (WCW-013): those changes have nowhere to go.
 */
export function discardOutbox() {
  queue = [];
  saveQueue();
}
