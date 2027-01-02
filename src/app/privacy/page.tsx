import type { Metadata } from "next";
import { CHANNEL_COUNT_ON } from "@/lib/domain/channels";
import { SIGNUP_COUNT_ON } from "@/lib/domain/signupSteps";
import { PLAN_COUNT_ON } from "@/lib/domain/planCount";
import { FUNNEL_COUNT_ON } from "@/lib/domain/funnelCount";
import { IMPORT_COUNT_ON } from "@/lib/domain/importCount";
import { posthogLive } from "@/lib/domain/posthog";
import { DROP_IT_IN } from "@/lib/domain/dropFlag";
import { LOW_BATTERY } from "@/lib/domain/lowBatteryFlag";
import { TOGETHER_SCORE } from "@/lib/domain/scoreFlag";
import { WEEK_PICTURE } from "@/lib/domain/weekPictureFlag";
import { WAVE1_COUNT_ON } from "@/lib/domain/waveCount";
import { MEAL_COUNT_ON } from "@/lib/domain/mealFlag";
import { AnalyticsChoice } from "@/components/growth/AnalyticsConsent";
import Link from "next/link";
import { BRAND, feedbackHref } from "@/lib/brand";
import { fact, legalNoIndex } from "@/lib/legal";
import { LegalPage } from "@/components/landing/LegalPage";

/** What Wave 1 counts, as far as this build has it. */
const WAVE1_COUNTED = [
  "a line you typed was read and shown as a card", "the card was added", "a question from another person was answered",
  ...(LOW_BATTERY ? ["a lighter day was suggested or taken"] : []),
  ...(TOGETHER_SCORE ? ["something you ticked off added to a week’s points"] : []),
  ...(WEEK_PICTURE ? ["a picture of a week was shared or saved"] : []),
];

// T-004 / T-015: written against what the code does on main (Supabase EU, email-code sign-in,
// device-only storage without an account, Free Together in the URL fragment, local .ics import,
// cookieless step counter, export and delete on You). Founder facts live in src/lib/legal.ts;
// a missing one is left out cleanly (Plamen, 2026-12-15). Template, not legal advice: a lawyer should read it.
export const metadata: Metadata = {
  title: "Privacy policy",
  description: `How ${BRAND.name} handles your data.`,
  robots: { index: !legalNoIndex, follow: true },
};

// WCW-193: the PostHog paragraphs show only where analytics can actually run: the founder's switch (or a
// preview build) AND the project key in this build. No key = the page says no analytics, as before.
const PH = posthogLive(process.env.NEXT_PUBLIC_POSTHOG_KEY, process.env.NEXT_PUBLIC_POSTHOG_PREVIEW === "1");

export default function Privacy() {
  const company = fact("companyName");
  const address = fact("address");
  const registration = fact("registration");
  const effective = fact("effectiveDate");
  const authority = fact("authority");
  const minimumAge = fact("minimumAge");
  const logs = fact("hostingLogRetention");
  const backups = fact("backupRetention");
  const support = fact("supportRetention");
  const sender = fact("emailSender");
  const mail = <a href={`mailto:${BRAND.contactEmail}`}>{BRAND.contactEmail}</a>;
  return (
    <LegalPage title="Privacy policy" updated="2 January 2027" draft={false} englishOnly>
      <p>
        {BRAND.name} is a private planner for the people you share life with. We collect as little as we can, we
        never sell your data, and we show no ads. This page explains what we keep, where, why, and what you can do
        about it.{effective && ` It applies from ${effective}.`}
      </p>

      <h2>The short version</h2>
      <ul>
        <li>Without an account, your plans stay in your browser on your device. We never receive them.</li>
        <li>With an account, your spaces are stored in the EU (Frankfurt, Germany) and only their members see them.</li>
        {PH ? (
          <li>
            No cookies and no ad trackers. Only if you tap “Yes” on our analytics question, we send seven anonymous usage
            steps to PostHog in the EU (see <a href="#analytics">Analytics, only with your yes</a>). We also count{" "}
            {FUNNEL_COUNT_ON ? "steps in the app" : "Free Together steps"} as plain daily totals, with nothing that identifies you.
          </li>
        ) : (
          <li>No cookies, no analytics, no ad trackers. We count {FUNNEL_COUNT_ON ? "steps in the app" : "Free Together steps"} as plain daily totals, with nothing that identifies you.</li>
        )}
        <li>You can download your data or delete your account yourself, in Settings.</li>
      </ul>

      <h2>Who is responsible for your data</h2>
      <p>
        The controller of your personal data is {company ?? `the operator of ${BRAND.name}`}
        {address && `, ${address}`}
        {registration && `, registered under ${registration}`}. For anything about privacy, write to {mail}. We have not appointed a data protection
        officer; the same address reaches the people who run {BRAND.name}.
      </p>

      <h2>Using {BRAND.name} without an account</h2>
      <p>
        Without an account, everything you add (spaces, plans, availability, tasks, lists, notes, polls and costs) is
        saved only in your browser on your device. It is not sent to us. You can export a copy or delete it all in
        Settings at any time. Clearing your browser data also deletes it, and we cannot get it back.
      </p>

      <h2>When you create an account</h2>
      <p>We store:</p>
      <ul>
        <li>your email address, to send you sign-in codes and, rarely, messages about your account or these terms;</li>
        <li>the name you give and your currency choice, so people in your spaces know who you are;</li>
        <li>
          the spaces you sync and what you and other members add to them: {TOGETHER_SCORE ? "plans, who is going, and whether they happened, were moved or didn’t, with who said so (for 14 months, also if the plan is deleted)" : "plans and who is going"}, availability, tasks
          and reminders, shopping lists and who added or bought what, notes, polls and votes, costs, shares and
          payments between members, monthly budgets and spend goals{LOW_BATTERY ? ", and what you ask each other about them, the answers and, if you leave the line that tells them why on, that you are taking it easy that day (for 14 days)" : DROP_IT_IN && ", and what you ask each other about them and the answers"};
        </li>
        <li>
          if you turn on alerts: the address your browser gives us to reach your device, which alerts you want, your
          quiet hours and your time zone;
        </li>
        <li>
          photos you share as the photo of the day in a shared space, with an optional caption, and who hearted or
          reported a photo (see Photos below);
        </li>
        <li>
          names of people you add to a space who have no account (for example a child or a flatmate), as you typed them;
        </li>
        <li>
          technical records our sign-in provider keeps to run the service securely, such as sign-in times, the IP
          address used and the browser type.
        </li>
      </ul>
      <p>
        Only the members of a space can see what is in it. Availability is shared as free or busy, never what you are
        doing. We do not read your contacts or your calendars.
      </p>
      {WEEK_PICTURE && (
        <p>
          Anyone in a space can make a picture of its week and share it with people outside the space. It shows when
          everybody is free, when somebody is busy, on how many days a shift of each kind begins (worked out from the
          hours that are marked), and on which days there are plans. It never says who is busy, though people who know
          you may be able to tell. A plan’s title is on it only if the person sharing it picks that plan, and then as
          it was written. The picture is made on their device and is never sent to us.
        </p>
      )}
      <p>
        If you add someone else’s name or details to a space, please make sure they are happy with that. They can
        write to us at {mail} to ask about it.
      </p>

      <h2>Voting from a poll link</h2>
      <p>
        Someone in a space can share a link to one of its polls. Whoever opens the link can vote without an account:
        they see the question, the answers and the names of who voted for what (unless the poll hides votes until it
        is decided), and vote under a name they type. We store that name and their answers with the poll, and the
        people in the space see them like any other vote. Their browser keeps a random number and the name for that
        poll, on their device only, so they can change their vote later. We keep nothing else about them: no email,
        no account, no cookie. Anyone in the space can turn the link off; the votes go when the poll or the space is
        deleted.
      </p>

      <h2>Free Together links</h2>
      <p>
        On <Link href="/t">Free Together</Link> you tap the times you are free and share a link. Your name, your free
        times, and any ideas and votes you add are written into the part of the link after the “#”, which browsers
        never send to a server. We do not receive or store them, unless you tap “Keep it in {BRAND.name}” and use an
        account: then the names and free times go into a space in your account. Anyone you send the link to can read
        what is in it, so share it only with the people you mean. Your browser remembers your name and the links and
        answers you made or opened there, on your device only, so you can carry on where you left off.
      </p>

      <h2>Photos</h2>
      <p>
        With an account, each member can share one photo a day in a shared space. Before a photo leaves your phone, it
        is resized and saved again on your device, which removes its location and camera details (EXIF). It is stored
        in a private storage area in the EU and only members of that space can see it, through links that expire
        after an hour. Photos are deleted automatically 30 days after they are shared; use Save to phone to keep one.
        You can delete your own photo at any time, and the owner of the space can remove any photo in it. If you
        report a photo, it is hidden for you at once; if two members report it, it is hidden for everyone and we
        review it, and we delete it if it breaks our <Link href="/terms">terms</Link> or the law. Only share photos
        of other people if they are happy with it.
      </p>

      <h2>Calendar files and shift rotas</h2>
      <p>
        When you import a calendar file (.ics) or a shift rota (.csv), it is read on your device and is never uploaded or
        saved. You see a preview first; nothing is kept until you tap Keep. We keep only when you are busy (start and end)
        for the weeks you pick, and, if you tick it, the rest of 08:00–22:00 on those days as free. Event titles, notes,
        places, people, links, attachments and calendar names are never kept. People in your spaces see “busy”, never
        what it is. These times are synced only if you use an account. Your device remembers which times came from which
        import, so you can delete them all at once under Bring in your calendar; your own times stay.
      </p>

      <h2>When you work and your area</h2>
      <p>
        When you first set up {BRAND.name} we ask when you usually work (for example daytime, shifts or nights). In
        Settings you can change that and, if you want, add your town or area: a town is enough, we never need a street
        address. These answers are kept only in your browser on your device: they are not sent to us, not synced to your
        account and not shown to the people in your spaces. We use when you work only to set the app up for you, for
        example to put shift tools first; nothing uses your town or area yet. You can clear both in Settings. They are
        included when you export a copy in Settings and deleted when you delete all data on this device or delete your
        account.
      </p>

      <h2>Shopping suggestions</h2>
      <p>
        To suggest what you often buy, your browser keeps a short list of the items added to each space’s shopping
        list, with how often and when. This list stays on your device: it is not sent to us, not synced to your
        account and not shown to anyone else. It is deleted when you delete that space, delete all data on this
        device or sign out.
      </p>

      <h2>What we count, and what we don’t</h2>
      <p>
        {PH ? "We use no advertising or tracking tools, and analytics only with your yes (below)." : "We use no analytics, advertising or tracking tools."} On Free Together we count how often each step is used (for
        example “a link was made” or “a result was saved”), as one number per step per day. The count holds no names,
        free times, links, cookies or IDs, and is not linked to you or your device. Errors in the app are recorded only
        on your device and are sent to us only if you copy a report and email it to us yourself.
      </p>
      {SIGNUP_COUNT_ON && (
        <p>
          We also count, the same way, four steps of creating an account: tapping “Create your free account”, asking for
          a sign-in code, finishing the account and starting a first shared space. Each is one number per day; we never
          receive who took the step, their email or anything about their device.
        </p>
      )}
      {PLAN_COUNT_ON && (
        <p>
          We also count, the same way, steps on the way to Pro: the pricing section being shown, which plan button was
          tapped, the sign-up screen being shown or finished with a paid plan picked, and the summary before payment being
          shown. Each is one number per day; we never receive who took the step, which space it was for or anything
          about their device.
        </p>
      )}
      {CHANNEL_COUNT_ON && (
        <p>
          We also count, the same way, where visits come from and how many of them go on to create an account. Your
          browser works out the source on your device, from a short tag in the link you followed (for example
          “?s=tiktok” or “utm_source=instagram” in an ad, or the link on a shared plan card) or from whether you came from a search engine, and
          sends us only the source’s name. We never receive the page you came from, and the source is forgotten when you
          close the tab. We also count how often our help pages are opened, as one number per page per day.
        </p>
      )}
      {FUNNEL_COUNT_ON && (
        <p>
          We also count, the same way, how the app is used: a visit starting, a plan being added, a plan being marked as
          kept, Today and its next time together being shown, the Sunday minute being shown or used, and a shift pattern
          being saved or filling the weeks ahead. For a few steps (a visit, a Free Together link made, opened or answered,
          an account finished, the pricing section and the summary before payment being shown) we also keep the same
          daily number split by the app’s language, the kind of device (phone, tablet or computer), where the visit came
          from, and the type and name of our own campaign in the link (for example “paid” and “founding300”). Your browser
          works these out on your device and sends only those names, never your screen size, browser, the page you came
          from or anything you wrote. Small groups are merged before we look at them, so no single visit stands out.
        </p>
      )}
      {FUNNEL_COUNT_ON && WAVE1_COUNT_ON && (
        <p>
          We count, the same way, that {WAVE1_COUNTED.slice(0, -1).join(", that ")}, and that {WAVE1_COUNTED.at(-1)}. Never what you typed: it is read on your device.
        </p>
      )}
      {FUNNEL_COUNT_ON && IMPORT_COUNT_ON && (
        <p>
          We also count calendar imports the same way: an import started, its preview shown, kept, failed (with a general
          reason such as “not a calendar file”), deleted, and a plan saved to a calendar app, split by the file type, a
          rough number of busy times (for example “10–49”), the number of weeks and the same language and device kind.
          Never the file, its name or anything in it.
        </p>
      )}
      <p>
        We also count alerts the same way: how often each kind is sent or held back by your daily limit, opened, acted
        on, and switched on or off, as one number per kind and day, with no names, spaces or IDs.
      </p>
      <p>
        We may compare two ways of offering Pro in shared spaces: Pro features locked with an
        upgrade option, or a short free Pro trial with no card. Each shared space is put in one group the first time
        its owner or an admin opens a Pro screen, and stays there. We store that group and, if a trial is started, its
        start and end date, with the space on our servers; nothing is stored in your browser for it. We also count how
        often the Pro screens are seen and tapped, as one number per group, step and day, with no names, spaces or IDs.
        When a space is deleted, its group and trial dates are deleted with it.
      </p>

      {PH && (
        <>
          <h3 id="analytics">Analytics, only with your yes</h3>
          <p>
            To see where people get stuck, we ask once whether we may send anonymous usage steps to PostHog, an analytics
            service, in its EU region (Frankfurt, Germany). If you tap “No” or never answer, nothing is sent and PostHog is
            not even loaded. If you tap “Yes”, your browser sends seven steps when they happen: a visit starting, a Free
            Together link made, a link answered, an overlap shown, a plan added, the sign-up screen shown, and the
            summary before payment shown. Each step carries only the part of the site (for example “landing” or “app”),
            the app’s language, the kind of device (phone, tablet or computer), where the visit came from and our own
            campaign name in the link, the app version, and a random ID that PostHog keeps in your browser so steps from
            the same browser can be put in order.
          </p>
          <p>
            We never send your name, email, account, the people in your spaces, your plans, free times or shifts, link
            codes, what you type, the full page address or the page you came from. We do not record your screen, we do not
            create a profile of you, and we have asked PostHog not to keep your IP address or look up your location. If
            the app crashes, the error type and the code line are sent, with emails, numbers and link details removed.
            PostHog keeps these events for one year and then deletes them.
          </p>
          {/* WCW-212: follows MEAL_COUNT_ON, which waits for Plamen's yes to these words. */}
          {MEAL_COUNT_ON && (
            <p>
              If you also turn on Meals (beta), your “Yes” covers five more steps: Meals offered, Meals turned on, a meal
              planned, a shopping list made from meals, and a meal marked as cooked. We never send which meal it was, its
              ingredients, portions, calories or cost.
            </p>
          )}
          <AnalyticsChoice />
        </>
      )}

      <h2>Cookies and storage on your device</h2>
      <p>
        {BRAND.name} sets no cookies. It uses your browser’s own storage only for what you asked it to do: your plans
        when you have no account, your sign-in session, changes waiting to sync while you are offline, your settings, when you work and your town or area,
        the days you logged something{LOW_BATTERY && ", the days you took it easy"}{(LOW_BATTERY || TOGETHER_SCORE) && ", the days your shared plans have stood on"}{TOGETHER_SCORE && ", the weeks you paused and the points you saw last"} and the stamps you earned, a pending invite and the address your code went to while you sign in, and your name and the links and answers you made or opened on Free Together. This is strictly necessary to provide
        the service, so it needs no consent banner. Nothing in it is read by anyone else. Clearing your browser data
        removes all of it.
      </p>
      {PH && (
        <p>
          The one exception is analytics: only after you tap “Yes”, PostHog keeps a random ID and its own settings in your
          browser storage (keys starting with “ph_”). We also remember your answer (yes or no) on your device so we don’t
          ask again. Tapping “No”, or turning analytics off above, removes PostHog’s storage.
        </p>
      )}

      <h2>Emails you send us</h2>
      <p>
        If you write to {mail}, we use your email and message to answer you, and keep them
        {support ? ` for ${support}` : " only as long as needed"} after the matter is closed, unless we need them longer to deal with a legal claim.
      </p>

      <h2>Paying for Pro</h2>
      <p>
        Payments for Pro are handled by Stripe. You enter your card or other payment details with Stripe, not with
        us, and we never see your full card number. From Stripe we keep your Stripe customer reference, which space
        your Pro covers, the plan, price, currency and billing period, and whether it is active, cancelled or
        refunded. Stripe keeps the details it needs for invoices and tax.
      </p>

      <h2>Why we may use your data (legal bases)</h2>
      <ul>
        <li>To run your account and the spaces you use, and to send sign-in codes: to perform our contract with you (GDPR art. 6(1)(b)).</li>
        <li>To keep the service secure, prevent abuse and fix problems, including sign-in records and server logs: our legitimate interest in a safe, working service (art. 6(1)(f)).</li>
        <li>To compare how Pro is offered, as described in What we count: our legitimate interest in pricing Pro fairly and keeping the free plan sustainable (art. 6(1)(f)).</li>
        {PH && <li>Analytics with PostHog: your consent (art. 6(1)(a) GDPR, and the consent rules for storing information on your device). You can withdraw it at any time on this page; that does not affect what was sent before.</li>}
        <li>To answer your emails: to perform our contract with you, or our legitimate interest in helping people who contact us.</li>
        <li>To take payment for Pro: to perform our contract with you (art. 6(1)(b)). To keep invoices and tax records: legal obligation (art. 6(1)(c)).</li>
      </ul>
      <p>
        We do not use your data for advertising, sell it, or make automated decisions about you that have legal or
        similarly significant effects. Where we rely on legitimate interest, you can object (see Your rights).
      </p>

      <h2>Who helps us run {BRAND.name}</h2>
      <p>These providers process data for us, only on our instructions and under data processing agreements:</p>
      <ul>
        <li>
          <strong>Supabase</strong>: database, sign-in, photo storage and server functions. Your account and synced spaces are stored
          in its EU region (Frankfurt, Germany).
        </li>
        <li>
          <strong>Hostinger</strong>: hosts this website. Its servers keep standard access logs, such as IP addresses
          {logs ? `, for ${logs}` : ""}.
        </li>
        {sender && <li><strong>Emails</strong> (sign-in codes, welcome, trial and Pro notices): sent by {sender}.</li>}
        <li><strong>Stripe</strong>: payments for Pro.</li>
        {PH && <li><strong>PostHog</strong> (PostHog Inc.): anonymous usage analytics, only with your yes. Stored in its EU region (Frankfurt, Germany).</li>}
      </ul>
      <p>
        If you turn on alerts, they reach your device through the service your browser’s maker runs for them, such as
        Apple, Google, Mozilla or Microsoft. It works for the browser’s maker, not for us. It sees which device an
        alert goes to, when, and what kind it is, such as a plan or a poll. It cannot read what the alert says, because
        we encrypt that for your browser.
      </p>
      <p>We will update this list before we add a provider that handles your personal data.</p>

      <h2>Transfers outside the EU</h2>
      <p>
        We store your data in the EU. Supabase, Inc. is based in the United States, so its staff or sub-processors
        may in limited cases access data from outside the EU, for example to keep the service running. Such transfers
        are covered by Supabase’s data processing agreement, which includes the European Commission’s Standard
        Contractual Clauses. Stripe, our payment provider, is covered the same way.{PH ? " So is PostHog, Inc., our analytics provider, which is also based in the United States: the data processing agreement we signed with it includes the same clauses." : ""} Write to {mail} for a copy of the relevant
        safeguards.
      </p>

      <h2>How long we keep it</h2>
      <ul>
        <li>
          Account data: while you have an account. When you delete your account (Settings, Delete my account), your
          account and the spaces only you use are deleted straight away. If you own a shared space that others still
          use, or sponsor a Pro subscription, you are asked to hand the space over, delete it or cancel first.
        </li>
        <li>
          In spaces shared with others, your past entries stay as “Former member”, without your name or account, so
          shared plans and balances stay correct.
        </li>
        <li>
          Photos of the day: 30 days after they are shared, or sooner if you delete them, the space owner removes them,
          or you delete your account; your photos and hearts go with your account. Removed photo files are cleared
          from storage within a day.
        </li>
        {backups && <li>Database backups: {backups}.</li>}
        {logs && <li>Website access logs: {logs}.</li>}
        <li>Invoices and tax records: as long as tax and accounting law requires.</li>
      </ul>

      <h2>Your rights</h2>
      <p>Under the GDPR you have the right to:</p>
      <ul>
        <li>get a copy of your data and information about how we use it (access);</li>
        <li>have wrong data corrected;</li>
        <li>have your data deleted;</li>
        <li>restrict how we use it while a question is open;</li>
        <li>receive your data in a portable format and have it passed to someone else;</li>
        <li>object to use based on our legitimate interest;</li>
        <li>withdraw consent at any time, where we ever ask for it.</li>
      </ul>
      <p>
        When signed in, you can download all your account data (as a JSON file, with the photos you shared) or delete your account yourself in
        Settings. For anything else, write to {mail} from the email address of your account, so we can check it is you.
        We reply within one month. If a request is complex we may need two more months, and we will tell you why within
        the first month. Using your rights is free.
      </p>

      <h2>Complaints</h2>
      <p>
        Please tell us first at {mail}, so we can try to put it right. You also have the right to complain to a data
        protection supervisory authority, in particular in the EU country where you live, work, or where you think the
        problem happened.{authority && ` Our lead authority is ${authority}.`}
      </p>

      <h2>Security</h2>
      <p>
        Data travels over encrypted connections (HTTPS). In our database, access rules let each person read only the
        spaces they are a member of. Sign-in uses one-time codes sent to your email, so we hold no passwords.
      </p>

      <h2>Children</h2>
      <p>
        {minimumAge
          ? `You must be at least ${minimumAge} to create an account on your own.`
          : "To create an account on your own, you must be old enough to agree to online services in your country (between 13 and 16 in the EU, depending on the country)."} A parent can add a child to a
        family space by name, without the child having an account. If you think a child under that age has created an
        account, write to {mail} and we will delete it.
      </p>

      <h2>Changes</h2>
      <p>
        If we change this policy in a way that matters, we will tell you in the app, and by email if you have an
        account, before the change applies. The date at the top shows the latest version.
      </p>

      <p>
        See also our <Link href="/terms">terms of use</Link>. <a href={feedbackHref}>Send us feedback</a>.
      </p>
    </LegalPage>
  );
}
