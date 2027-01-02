/**
 * Sends one email through Hostinger's Mail API (WCW-125, WCW-D87): the
 * founder's own wecanwhen.app mailbox, so no new company handles addresses.
 * No Deno globals here: fetch is passed in, so vitest covers it.
 *
 *   GET  https://api.mail.hostinger.com/api/v1/me                         → mailboxes the token may use
 *   POST https://api.mail.hostinger.com/api/v1/mailboxes/{id}/send        → 204 accepted
 *
 * The token (Hostinger hPanel → Emails → Agentic Mail → API access, scoped to
 * one mailbox) lives only in the Edge Function secret HOSTINGER_MAIL_TOKEN.
 */

export const MAIL_API = "https://api.mail.hostinger.com";

export interface Outgoing {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export type SendResult = { ok: true } | { ok: false; retry: boolean; error: string };

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export interface Mailer {
  /** The mailbox address mail goes out from. */
  from: string;
  send(m: Outgoing): Promise<SendResult>;
}

/** Plain address check: one @, no spaces or angle brackets, so nothing can add a header. */
export function plainAddress(a: string): boolean {
  return /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(a) && a.length <= 254;
}

/**
 * Finds the mailbox the token may send from. With `from` set it must be one of
 * them; otherwise the token must reach exactly one mailbox (scope it that way).
 */
export async function hostingerMailer(fetchFn: Fetch, token: string, displayName: string, from?: string): Promise<Mailer> {
  const auth = { authorization: `Bearer ${token}`, accept: "application/json" };
  const r = await fetchFn(`${MAIL_API}/api/v1/me`, { method: "GET", headers: auth });
  if (!r.ok) throw new Error(`Hostinger Mail API: /me answered ${r.status}`);
  const body = await r.json() as { data?: { mailboxes?: { resourceId: string; address: string }[] } };
  const boxes = body.data?.mailboxes ?? [];
  const box = from ? boxes.find((b) => b.address.toLowerCase() === from.toLowerCase()) : boxes.length === 1 ? boxes[0] : undefined;
  if (!box) {
    throw new Error(from
      ? `Hostinger Mail API: the token cannot send from ${from}`
      : `Hostinger Mail API: the token reaches ${boxes.length} mailboxes; scope it to one or set EMAIL_FROM`);
  }
  const url = `${MAIL_API}/api/v1/mailboxes/${encodeURIComponent(box.resourceId)}/send`;
  return {
    from: box.address,
    async send(m) {
      if (!plainAddress(m.to)) return { ok: false, retry: false, error: "bad address" };
      let res: Response;
      try {
        res = await fetchFn(url, {
          method: "POST",
          headers: { ...auth, "content-type": "application/json" },
          body: JSON.stringify({ to: [m.to], displayName, subject: m.subject, html: m.html, text: m.text }),
        });
      } catch (e) {
        return { ok: false, retry: true, error: `network: ${e instanceof Error ? e.message : String(e)}`.slice(0, 200) };
      }
      if (res.status >= 200 && res.status < 300) return { ok: true };
      // 422 = the message itself is wrong; retrying will not help. 429/5xx = try again later.
      const retry = res.status === 429 || res.status >= 500;
      return { ok: false, retry, error: `Hostinger ${res.status}` };
    },
  };
}
