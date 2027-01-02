import { getState } from "@/lib/store";

/**
 * Before anything outside /app writes (WCW-252). Only the app listens for changes to send up, so what a signed-in
 * person kept on /t was in no queue, and the next download took it away again. Loads the sync code on that tap, and
 * only on a phone with an account. Throws when it can't be loaded: then nothing may be written.
 */
export async function listenForSync(): Promise<void> {
  if (getState().cloud) (await import("./sync")).wire();
}
