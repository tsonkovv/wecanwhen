"use client";
/**
 * Keeps a saved rota filled in ahead (roadmap A2): when the app opens, the days after
 * the last ones it filled get the rota's shifts, up to six weeks out, only where nothing
 * is marked yet. With an account it waits for the first sync, so it sees what's there.
 */
import { useEffect } from "react";
import { useSyncStatus } from "@/lib/cloud/sync";
import { todayISO } from "@/lib/dates";
import { useProSpaces } from "@/lib/proSpaces";
import { autofill } from "@/lib/rota";
import { unlogged } from "@/lib/logWatch";
import { getRota, setRota } from "@/lib/rotaStore";
import { getStamps } from "@/lib/stamps";
import { countStep } from "@/lib/togetherCount";
import { actions, getState, ME, useAppState } from "@/lib/store";

let ranOn = "";

export function RotaAutofill() {
  const s = useAppState();
  const sync = useSyncStatus();
  const pro = useProSpaces();
  const ready = !!s && (!s.cloud || (sync.phase === "synced" && !!sync.lastSync));
  useEffect(() => {
    const today = todayISO();
    if (!ready || ranOn === today) return;
    const rota = getRota();
    if (!rota) return;
    ranOn = today;
    const st = getState();
    const targets = st.spaces.filter((x) => x.members.some((m) => m.id === ME)).map((x) => ({ spaceId: x.id, memberId: ME, label: pro.has(x.id) }));
    const run = autofill(st.availability, rota, getStamps(), targets, today);
    if (!run) return;
    if (run.add.length) {
      unlogged(() => actions.swapAvailability([], run.add));
      countStep("rota_autofilled");
    }
    setRota(run.rota);
  }, [ready, pro]);
  return null;
}
