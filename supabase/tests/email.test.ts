/** User emails (WCW-125, WCW-D87): ../functions/_shared/email.ts and mailer.ts. Fictional people only. */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AUTH_CODE_SUBJECT, appLink, authCodeTemplate, clean, daysLeft, escapeHtml, renderEmail } from "../functions/_shared/email";
import { hostingerMailer, plainAddress } from "../functions/_shared/mailer";

const NOW = new Date("2026-12-16T10:00:00Z");
const TEMPLATE = join(__dirname, "..", "templates", "code.html");

const links = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);

describe("renderEmail", () => {
  it("welcome greets by name, links only to the app and has a text part", () => {
    const m = renderEmail("welcome", { name: "Ana" }, NOW);
    expect(m.subject).toBe("Welcome to WeCanWhen, Ana");
    expect(m.html).toContain("Hi Ana,");
    expect(m.text).toContain("Open WeCanWhen: https://wecanwhen.app/app");
    for (const l of links(m.html)) expect(l.startsWith("https://wecanwhen.app")).toBe(true);
  });

  it("welcome without a name never shows an empty greeting", () => {
    const m = renderEmail("welcome", { name: "  " }, NOW);
    expect(m.subject).toBe("Welcome to WeCanWhen");
    expect(m.html).toContain("Hi,");
  });

  it("escapes names and space names people typed", () => {
    const m = renderEmail("pro_on", { name: `<img src=x onerror=alert(1)>`, spaceName: `Flat "A" & <b>` }, NOW);
    expect(m.html).not.toContain("<img src=x");
    expect(m.html).not.toContain("<b>");
    expect(m.html).toContain("Flat &quot;A&quot; &amp; &lt;b&gt;");
    expect(m.subject).toBe(`Pro is on for Flat "A" & <b>`);
  });

  it("trial ending counts days and says nothing is deleted", () => {
    const m = renderEmail("trial_ending", { name: "Ben", spaceName: "Home", endsAt: "2026-12-19T09:00:00Z" }, NOW);
    expect(m.subject).toBe("Pro for Home ends in 3 days");
    expect(m.text).toContain("Saturday 19 December");
    expect(m.text).toContain("Nothing is deleted");
    expect(m.text).toContain("https://wecanwhen.app/app/pro");
    expect(renderEmail("trial_ending", { name: "", spaceName: "Home", endsAt: "2026-12-17T08:00:00Z" }, NOW).subject)
      .toBe("Pro for Home ends tomorrow");
  });

  it("pro on tells lifetime buyers there is nothing to renew", () => {
    expect(renderEmail("pro_on", { name: "Cy", spaceName: "Trip", lifetime: true }, NOW).text).toContain("nothing to renew");
    // the way there as the app names it; plans can't be switched, so no "change"
    for (const part of ["text", "html"] as const) {
      const mail = renderEmail("pro_on", { name: "Cy", spaceName: "Trip" }, NOW)[part];
      expect(mail).toContain("To cancel or update your card, open Settings in the app, then WeCanWhen Pro, then Manage billing.");
      expect(mail).not.toMatch(/under You|change or cancel/);
    }
  });

  it("has no tracking pixels or remote fonts", () => {
    for (const kind of ["welcome", "trial_ending", "pro_on"] as const) {
      const { html } = renderEmail(kind, { name: "Ana", spaceName: "Flat", endsAt: "2026-12-18T00:00:00Z" }, NOW);
      expect([...html.matchAll(/<img /g)].length).toBe(1); // the logo only
      expect(html).not.toMatch(/fonts\.googleapis|@import|<link /);
    }
  });
});

describe("helpers", () => {
  it("clean trims, collapses and cuts", () => {
    expect(clean("  a \n b ")).toBe("a b");
    expect(clean("x".repeat(80), 10)).toHaveLength(10);
    expect(clean(null)).toBe("");
  });
  it("appLink keeps links on wecanwhen.app", () => {
    expect(appLink("/app/pro")).toBe("https://wecanwhen.app/app/pro");
    expect(appLink("//evil.example")).toBe("https://wecanwhen.app/app");
    expect(appLink("https://evil.example")).toBe("https://wecanwhen.app/app");
  });
  it("daysLeft is never below 1", () => {
    expect(daysLeft("2026-12-16T11:00:00Z", NOW)).toBe(1);
    expect(daysLeft("2026-12-15T11:00:00Z", NOW)).toBe(1);
  });
  it("escapeHtml covers quotes", () => {
    expect(escapeHtml(`'"<>&`)).toBe("&#39;&quot;&lt;&gt;&amp;");
  });
});

describe("Supabase sign-in code template", () => {
  it("supabase/templates/code.html is built from authCodeTemplate()", () => {
    // UPDATE_EMAIL_TEMPLATES=1 npx vitest run supabase/tests/email.test.ts rewrites it.
    if (process.env.UPDATE_EMAIL_TEMPLATES) writeFileSync(TEMPLATE, authCodeTemplate());
    expect(readFileSync(TEMPLATE, "utf8")).toBe(authCodeTemplate());
  });
  it("shows the code and has no sign-in link that a mail scanner could burn", () => {
    const html = authCodeTemplate();
    expect(html).toContain("{{ .Token }}");
    expect(html).not.toContain("ConfirmationURL");
    expect(links(html)).toEqual(["https://wecanwhen.app"]);
    expect(AUTH_CODE_SUBJECT).toContain("{{ .Token }}");
  });
});

describe("hostingerMailer", () => {
  const box = { resourceId: "mbx_1", address: "hello@wecanwhen.app" };
  const fake = (status: number, mailboxes = [box]) => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchFn = async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      if (url.endsWith("/api/v1/me")) return new Response(JSON.stringify({ data: { orderResourceId: "o", mailboxes } }), { status: 200 });
      return new Response(null, { status });
    };
    return { calls, fetchFn };
  };
  const msg = { to: "ana@test.invalid", subject: "Hi", html: "<p>Hi</p>", text: "Hi" };

  it("sends from the one mailbox the token reaches", async () => {
    const { calls, fetchFn } = fake(204);
    const m = await hostingerMailer(fetchFn, "tok", "WeCanWhen");
    expect(m.from).toBe("hello@wecanwhen.app");
    expect(await m.send(msg)).toEqual({ ok: true });
    const send = calls[1];
    expect(send.url).toBe("https://api.mail.hostinger.com/api/v1/mailboxes/mbx_1/send");
    expect((send.init.headers as Record<string, string>).authorization).toBe("Bearer tok");
    expect(JSON.parse(String(send.init.body))).toEqual({ to: ["ana@test.invalid"], displayName: "WeCanWhen", subject: "Hi", html: "<p>Hi</p>", text: "Hi" });
  });

  it("refuses a token that reaches several mailboxes unless EMAIL_FROM picks one", async () => {
    const two = [box, { resourceId: "mbx_2", address: "support@wecanwhen.app" }];
    await expect(hostingerMailer(fake(204, two).fetchFn, "tok", "WeCanWhen")).rejects.toThrow(/2 mailboxes/);
    const m = await hostingerMailer(fake(204, two).fetchFn, "tok", "WeCanWhen", "Hello@wecanwhen.app");
    expect(m.from).toBe("hello@wecanwhen.app");
  });

  it("retries rate limits and server errors, not bad requests", async () => {
    for (const [status, retry] of [[429, true], [502, true], [422, false]] as const) {
      const m = await hostingerMailer(fake(status).fetchFn, "tok", "WeCanWhen");
      expect(await m.send(msg)).toEqual({ ok: false, retry, error: `Hostinger ${status}` });
    }
  });

  it("never sends to an address that could add headers", async () => {
    const { calls, fetchFn } = fake(204);
    const m = await hostingerMailer(fetchFn, "tok", "WeCanWhen");
    expect(await m.send({ ...msg, to: "a@b.c, evil@x.y" })).toMatchObject({ ok: false, retry: false });
    expect(calls).toHaveLength(1);
    expect(plainAddress("ana@test.invalid")).toBe(true);
    expect(plainAddress("Ana <ana@test.invalid>")).toBe(false);
  });
});
