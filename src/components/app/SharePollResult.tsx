"use client";
/**
 * Share a decided poll as a little card (WCW-146). "Share the result" on a
 * decided poll opens a sheet with the card drawn on this phone: Light or Dark,
 * names or initials only, then the share sheet (or a download on a computer).
 * Nothing is uploaded; the card holds only what everyone in the space already
 * sees on the poll.
 */
import { useCallback, useMemo, useState } from "react";
import { Icon } from "@astryxdesign/core/Icon";
import { ShareCardSheet, type CardLook } from "@/components/app/ShareCardSheet";
import { glyph } from "@/components/ui/glyph";
import { initialsOf, pollResult, type PollResult } from "@/lib/domain/pollResult";
import { avatarSrc } from "@/lib/avatars";
import { fmtDayShort, fmtTime } from "@/lib/dates";
import { useI18n } from "@/lib/i18n";
import { pollShareText, verdictLine } from "@/lib/pollCardText";
import { pressable } from "@/lib/press";
import { haptic } from "@/lib/prefs";
import { ME, memberAvatar, memberName, spaceById, type Poll, type State } from "@/lib/store";
import type { PollCardInput, PollCardPerson } from "@/lib/pollCard";

const MINI_DOTS = ["#C9A7F2", "#FFB38C", "#9FD8F5", "#E6F29A", "#F5A9C9", "#B9E3C6"];

/** The winner on the mini card: a date poll's time as "Tue 22 Dec · 19:00", anything else as it was written. */
function miniWinner(r: PollResult): string {
  return r.start === undefined ? r.winner.label : `${fmtDayShort(r.start)} · ${fmtTime(r.start)}`;
}

export function SharePollResult({ s, poll }: { s: State; poll: Poll }) {
  const { tr, trc } = useI18n();
  const [open, setOpen] = useState(false);

  const input = useMemo((): Omit<PollCardInput, "dark" | "initialsOnly" | "shape"> | null => {
    const result = pollResult(poll);
    if (!result) return null;
    const sp = spaceById(s, poll.spaceId);
    const people: Record<string, PollCardPerson> = {};
    for (const id of new Set(poll.options.flatMap((o) => o.votes))) {
      people[id] = { id, name: id === ME ? s.profile.name || trc("person", "You") : memberName(s, id), avatar: memberAvatar(s, id) };
    }
    const nameOf = (id: string) => (id === ME ? s.profile.name || trc("person", "You") : memberName(s, id));
    const person = (id: string): PollCardPerson => people[id] ?? { id, name: nameOf(id), avatar: memberAvatar(s, id) };
    // A date poll that became a plan: who said Going, or before anyone answered, who picked it.
    const ev = poll.eventId ? s.events.find((x) => x.id === poll.eventId) : undefined;
    const answered = !!ev?.rsvp && Object.keys(ev.rsvp).length > 0;
    const plan = ev && result.start !== undefined
      ? { title: ev.title, answered, going: answered ? (sp?.members ?? []).filter((m) => ev.rsvp?.[m.id] === "going").map((m) => person(m.id)) : result.pickedBy.map(person) }
      : undefined;
    return { result, plan, space: sp?.name ?? "", people, me: ME };
  }, [s, poll, trc]);

  const draw = useCallback(async (look: CardLook) => {
    if (!input) throw new Error("not decided");
    const { pollCardFile } = await import("@/lib/pollCard");
    return pollCardFile({ ...input, ...look });
  }, [input]);
  if (!input) return null;
  const { question, winner } = input.result;

  return (
    <>
      {/* The mini card: the result as a little stamped slip. Tapping it opens the full card to share. */}
      <button
        type="button"
        className="poll-mini"
        {...pressable}
        data-plan={input.plan ? "" : undefined}
        aria-label={tr("Share the result: {winner}", { winner: winner.label })}
        onClick={() => { haptic("tap"); setOpen(true); }}
      >
        <span className="poll-mini-stamp" aria-hidden>{input.plan ? tr("It’s a plan") : tr("Decided")}</span>
        <span className="poll-mini-q">{input.plan?.title ?? question}</span>
        <span className="poll-mini-win"><span className="poll-mini-mark">{miniWinner(input.result)}</span></span>
        <span className="poll-mini-verdict">{verdictLine(input.result)}</span>
        <span className="poll-mini-foot">
          <span className="poll-mini-faces" aria-hidden>
            {(input.plan?.going ?? input.result.pickedBy.map((id) => input.people[id])).filter(Boolean).slice(0, 5).map((x, i) =>
              avatarSrc(x.avatar)
                // eslint-disable-next-line @next/next/no-img-element -- an inline SVG data URL drawn on this device
                ? <img key={x.id} src={avatarSrc(x.avatar)} alt="" />
                : <span key={x.id} className="poll-mini-initials" style={{ background: MINI_DOTS[i % MINI_DOTS.length] }}>{initialsOf(x.name).slice(0, 2)}</span>,
            )}
          </span>
          <span className="poll-mini-share"><Icon icon={glyph("share")} size="sm" /> {tr("Share")}</span>
        </span>
      </button>
      <ShareCardSheet
        isOpen={open}
        onClose={() => setOpen(false)}
        title={tr("Share the result")}
        draw={draw}
        alt={() => tr("Card: {question} {winner}", { question, winner: winner.label })}
        text={pollShareText(question, winner.label)}
        note={tr("Made on this phone. Only what the poll shows: the question, the answers and who voted.")}
        hasStory
      />
    </>
  );
}
