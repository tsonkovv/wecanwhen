/**
 * On-device error log. WeCanWhen promises that data stays on the device, so
 * client errors are NOT sent anywhere: they are kept (last 20, trimmed) in this
 * browser so the user can copy a report for support from You → Diagnostics.
 * Production availability is monitored separately by the scheduled smoke
 * tests (.github/workflows/production-monitor.yml).
 * A remote error reporter needs a founder decision first (privacy contract).
 */
export const DIAG_KEY = "wcw-diagnostics";
const MAX = 20;

export const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || "dev";

export interface ErrorEntry {
  at: string;
  kind: "error" | "rejection";
  message: string;
  stack?: string;
  path: string;
  version: string;
}

const trim = (s: unknown, n: number) => String(s ?? "").slice(0, n);

export function readErrors(): ErrorEntry[] {
  try {
    const list = JSON.parse(localStorage.getItem(DIAG_KEY) || "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function recordError(kind: ErrorEntry["kind"], err: unknown) {
  try {
    const e = err instanceof Error ? err : null;
    const entry: ErrorEntry = {
      at: new Date().toISOString(),
      kind,
      message: trim(e?.message ?? err, 300),
      stack: e?.stack ? trim(e.stack, 1200) : undefined,
      path: location.pathname, // no query string or hash
      version: APP_VERSION,
    };
    localStorage.setItem(DIAG_KEY, JSON.stringify([entry, ...readErrors()].slice(0, MAX)));
  } catch {}
}

export function clearErrors() {
  try {
    localStorage.removeItem(DIAG_KEY);
  } catch {}
}

export function diagnosticsReport(swVersion: string | null): string {
  const errors = readErrors();
  return [
    `WeCanWhen ${APP_VERSION}`,
    `Service worker: ${swVersion ?? "none"}`,
    `Installed: ${matchMedia("(display-mode: standalone)").matches ? "yes" : "no"}`,
    `Browser: ${navigator.userAgent}`,
    `Errors (${errors.length}):`,
    ...errors.map((e) => `- ${e.at} ${e.kind} ${e.path} [${e.version}] ${e.message}${e.stack ? `\n  ${e.stack.split("\n").slice(0, 4).join("\n  ")}` : ""}`),
  ].join("\n");
}

/** Asks a service worker something it answers on a port; null when it hasn't after a second. */
export function askWorker(worker: ServiceWorker, type: string): Promise<unknown> {
  return new Promise((resolve) => {
    const ch = new MessageChannel();
    const t = setTimeout(() => resolve(null), 1000);
    ch.port1.onmessage = (ev) => {
      clearTimeout(t);
      resolve(ev.data);
    };
    worker.postMessage({ type }, [ch.port2]);
  });
}

/** Asks a service worker, the active one if none is given, for its version (stamped at build time). */
export async function serviceWorkerVersion(worker?: ServiceWorker): Promise<string | null> {
  const sw = worker ?? (typeof navigator !== "undefined" ? navigator.serviceWorker?.controller : null);
  const version = sw ? await askWorker(sw, "GET_VERSION") : null;
  return version == null ? null : String(version);
}

/**
 * Whether a service worker is of the release this page runs. The worker's version is the
 * release's own plus what its files add up to: "0.7.0-9896da63b6bb82bc" (scripts/stamp-release.mjs).
 */
export const isThisRelease = (worker: string | null, page: string = APP_VERSION) =>
  !!worker && /-[0-9a-f]{16}$/.test(worker) && worker.slice(0, -17) === page;
