/**
 * Branded user emails (WCW-125). Pure: no Deno, no network, no database, so
 * vitest covers it (supabase/tests/email.test.ts) and email-send only moves
 * data around it.
 *
 * One layout for every email WeCanWhen sends itself, plus the sign-in code
 * template that Supabase Auth sends (supabase/templates/code.html is built from
 * authCodeTemplate() and a test keeps them equal).
 *
 * Rules: no tracking pixels, no click tracking, no remote fonts; every email
 * has a plain-text part; anything a person typed (names, space names) is
 * escaped; links only go to wecanwhen.app.
 */

export const APP_ORIGIN = "https://wecanwhen.app";
export const FROM_NAME = "WeCanWhen";
const LOGO = `${APP_ORIGIN}/icons/icon-192.png`;
const TZ = "Europe/Prague";

const C = {
  canvas: "#FFF7F3",
  surface: "#FFFFFF",
  ink: "#2E1649",
  muted: "#6B5A80",
  plum: "#3F2766",
  lilacSoft: "#F1E8FC",
  line: "#EADFF5",
};
const FONT = "Figtree, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

export type EmailKind = "welcome" | "trial_ending" | "pro_on";

export interface EmailData {
  /** The person's display name; empty when they have not given one. */
  name: string;
  /** Shared space the email is about (trial_ending, pro_on). */
  spaceName?: string;
  /** ISO time the trial ends (trial_ending). */
  endsAt?: string;
  /** True for a lifetime pass (pro_on). */
  lifetime?: boolean;
}

export interface Rendered {
  subject: string;
  html: string;
  text: string;
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Collapses whitespace and cuts very long names so a subject line stays sane. */
export function clean(s: string | null | undefined, max = 60): string {
  const t = (s ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

/** Only our own pages, so a stored value can never turn into a link elsewhere. */
export function appLink(path: string): string {
  const p = path.startsWith("/") && !path.startsWith("//") ? path : "/app";
  return `${APP_ORIGIN}${p}`;
}

export function formatDay(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "soon";
  const opts: Intl.DateTimeFormatOptions = { timeZone: TZ, weekday: "long", day: "numeric", month: "long" };
  if (d.getUTCFullYear() !== now.getUTCFullYear()) opts.year = "numeric";
  return new Intl.DateTimeFormat("en-GB", opts).format(d);
}

/** Whole days left, rounded up, never below 1 while the trial still runs. */
export function daysLeft(iso: string, now: Date = new Date()): number {
  const ms = new Date(iso).getTime() - now.getTime();
  return Math.max(1, Math.ceil(ms / 86_400_000));
}

// ---------------------------------------------------------------- layout

/** A block of the email body. Text is escaped here, so callers pass plain text. */
export type Block =
  | { p: string }
  | { list: string[] }
  | { code: string }
  | { button: { label: string; href: string } }
  | { note: string };

interface Layout {
  /** Hidden preview line shown after the subject in most inboxes. */
  preheader: string;
  heading: string;
  blocks: Block[];
  /** Why the person got this email, shown small in the footer. */
  reason: string;
}

const pStyle = `margin:0 0 16px;font-size:16px;line-height:24px;color:${C.ink};`;

function blockHtml(b: Block, raw: boolean): string {
  const t = (s: string) => (raw ? s : escapeHtml(s));
  if ("p" in b) return `<p style="${pStyle}">${t(b.p)}</p>`;
  if ("note" in b) return `<p style="margin:0 0 16px;font-size:14px;line-height:21px;color:${C.muted};">${t(b.note)}</p>`;
  if ("list" in b) {
    const items = b.list.map((x) =>
      `<tr><td valign="top" style="padding:0 10px 10px 0;font-size:16px;line-height:24px;color:${C.plum};">&#9679;</td>` +
      `<td style="padding:0 0 10px;font-size:16px;line-height:24px;color:${C.ink};">${t(x)}</td></tr>`).join("");
    return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 8px;">${items}</table>`;
  }
  if ("code" in b) {
    return `<div style="margin:8px 0 24px;padding:18px 12px;background:${C.lilacSoft};border-radius:14px;text-align:center;` +
      `font-size:34px;line-height:40px;letter-spacing:8px;font-weight:700;color:${C.plum};font-family:${FONT};">${t(b.code)}</div>`;
  }
  const href = escapeHtml(b.button.href);
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;"><tr>` +
    `<td style="border-radius:999px;background:${C.plum};">` +
    `<a href="${href}" style="display:inline-block;padding:14px 28px;font-size:16px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:999px;font-family:${FONT};">${t(b.button.label)}</a>` +
    `</td></tr></table>`;
}

function blockText(b: Block): string {
  if ("p" in b) return b.p;
  if ("note" in b) return b.note;
  if ("list" in b) return b.list.map((x) => `- ${x}`).join("\n");
  if ("code" in b) return b.code;
  return `${b.button.label}: ${b.button.href}`;
}

/**
 * `raw` leaves text unescaped: only for the Supabase template, whose
 * {{ .Token }} must reach Supabase untouched. Never for stored values.
 */
export function layout(l: Layout, raw = false): { html: string; text: string } {
  const t = (s: string) => (raw ? s : escapeHtml(s));
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light only">
<title>${t(l.heading)}</title>
</head>
<body style="margin:0;padding:0;background:${C.canvas};font-family:${FONT};-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.canvas};">${t(l.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.canvas};">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;">
<tr><td style="padding:0 4px 20px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="padding-right:10px;"><img src="${LOGO}" width="36" height="36" alt="" style="display:block;border:0;border-radius:10px;"></td>
<td style="font-size:20px;font-weight:700;color:${C.ink};font-family:${FONT};">WeCanWhen</td>
</tr></table>
</td></tr>
<tr><td style="background:${C.surface};border-radius:24px;overflow:hidden;">
<div style="height:6px;line-height:6px;font-size:0;background:#C9A7F2;background-image:linear-gradient(90deg,#A98BF7,#E59BE0,#FFB38C);">&nbsp;</div>
<div style="padding:28px 28px 12px;">
<h1 style="margin:0 0 16px;font-size:26px;line-height:32px;font-weight:700;color:${C.ink};font-family:${FONT};">${t(l.heading)}</h1>
${l.blocks.map((b) => blockHtml(b, raw)).join("\n")}
</div>
</td></tr>
<tr><td style="padding:20px 8px 0;font-size:13px;line-height:19px;color:${C.muted};font-family:${FONT};">
${t(l.reason)}<br>
WeCanWhen · Find time. Make plans. Do life together. · <a href="${APP_ORIGIN}" style="color:${C.muted};">wecanwhen.app</a>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>
`;
  const text = [l.heading, "", ...l.blocks.map(blockText).flatMap((x) => [x, ""]), "--", l.reason,
    "WeCanWhen · Find time. Make plans. Do life together. · wecanwhen.app"].join("\n");
  return { html, text };
}

// ---------------------------------------------------------------- the emails

const REPLY = "Questions or ideas? Write to support@wecanwhen.app. A real person reads it.";

export function renderEmail(kind: EmailKind, data: EmailData, now: Date = new Date()): Rendered {
  const name = clean(data.name, 40);
  const space = clean(data.spaceName, 60) || "your space";
  const hi = name ? `Hi ${name},` : "Hi,";

  if (kind === "welcome") {
    const { html, text } = layout({
      preheader: "Three small things that make it work from day one.",
      heading: "You're in.",
      blocks: [
        { p: hi },
        { p: "WeCanWhen is where you and your people find time, make plans and keep everyday life together, without the endless group chat." },
        { p: "Three small things make it work from day one:" },
        { list: [
          "Paint your week, so others see when you're free without asking.",
          "Invite your people with the link in your space. They join with one code, no password.",
          "Tap Find time to see the hours you're all free, then plan it.",
        ] },
        { button: { label: "Open WeCanWhen", href: appLink("/app") } },
        { note: REPLY },
      ],
      reason: "You got this email because you just created a WeCanWhen account.",
    });
    return { subject: name ? `Welcome to WeCanWhen, ${name}` : "Welcome to WeCanWhen", html, text };
  }

  if (kind === "trial_ending") {
    const ends = data.endsAt ?? now.toISOString();
    const n = daysLeft(ends, now);
    const left = n === 1 ? "tomorrow" : `in ${n} days`;
    const { html, text } = layout({
      preheader: `Nothing is deleted when it ends. Here's what changes.`,
      heading: `Pro for ${space} ends ${left}`,
      blocks: [
        { p: hi },
        { p: `Your free Pro trial in ${space} ends on ${formatDay(ends, now)}. After that, ${space} goes back to Free.` },
        { p: "Nothing is deleted and nobody is removed. Your plans, lists and people all stay." },
        { p: "If Pro has been useful, you can keep it for everyone in the space. One person pays, everyone gets it." },
        { button: { label: "Keep Pro", href: appLink("/app/pro") } },
        { note: "No card was taken for the trial, and nothing is charged unless you choose Pro." },
      ],
      reason: `You got this email because you started a free Pro trial in ${space}.`,
    });
    return { subject: `Pro for ${space} ends ${left}`, html, text };
  }

  // pro_on
  const { html, text } = layout({
    preheader: `Everyone in ${space} has Pro now.`,
    heading: `Pro is on for ${space}`,
    blocks: [
      { p: hi },
      { p: `Thank you. Pro is now on for everyone in ${space}, at no extra cost to them.` },
      { p: data.lifetime
        ? "You chose the lifetime pass, so there is nothing to renew. Pro stays on for this space."
        : "Your receipt comes from Stripe in a separate email. To cancel or update your card, open Settings in the app, then WeCanWhen Pro, then Manage billing." },
      { button: { label: `Open ${space}`, href: appLink("/app") } },
      { note: REPLY },
    ],
    reason: `You got this email because you bought Pro for ${space}.`,
  });
  return { subject: `Pro is on for ${space}`, html, text };
}

// ---------------------------------------------------------------- Supabase Auth

/**
 * The sign-in code email Supabase Auth sends, for both "Confirm sign up" (new
 * people) and "Magic link or OTP" (returning people). Code only, no sign-in
 * link: mail scanners open links and burn the code (brain handoff T-010).
 */
export const AUTH_CODE_SUBJECT = "{{ .Token }} is your WeCanWhen code";

export function authCodeTemplate(): string {
  return layout({
    preheader: "Enter it in WeCanWhen to continue. It works once.",
    heading: "Here's your code",
    blocks: [
      { p: "Enter it in WeCanWhen to continue:" },
      { code: "{{ .Token }}" },
      { p: "It works once and only for a short time, so use it now." },
      { note: "Didn't ask for it? You can ignore this email. Nobody can get in without the code." },
    ],
    reason: "You got this email because someone asked to sign in to WeCanWhen with this address.",
  }, true).html;
}
