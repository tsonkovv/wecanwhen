"use client";
/**
 * The invitation to a space (WCW-257): the paper card of a plan or a poll, with our mark on the stamp. The one who
 * sends it sees it in the invite sheet, the one who opens the link sees the same card on the join page.
 */
import { useI18n } from "@/lib/i18n";
import { invitationWords } from "@/lib/inviteText";
import { InviteCard } from "./InviteCard";

export function SpaceInvitation({ space, by, to, place }: { space?: string; by?: string; to?: string; place: "page" | "sheet" }) {
  useI18n();
  const words = invitationWords({ space, by, to });
  return (
    <InviteCard
      seed={`invite|${space ?? ""}|${by ?? ""}|${to ?? ""}`}
      from={words.from}
      hue="purple"
      stamp="mark"
      title={words.title}
      when={words.to}
      note={words.note}
      place={place}
      level={place === "page" ? 1 : 2}
    />
  );
}
