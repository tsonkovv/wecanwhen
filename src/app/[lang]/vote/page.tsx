import { notFound } from "next/navigation";
import { GuestVote } from "@/components/vote/GuestVote";
import { serverTr } from "@/lib/i18n/server";
import { voteMetadata } from "@/lib/shareMeta";
import { isSiteLang, SITE_LANGS } from "@/lib/site/t";
import "../../t/together.css";
import "../../vote/vote.css";
import "../../site.css";

// In Czech, Polish, Ukrainian and Bulgarian (WCW-211): same page, link preview in the sender's language.
export const dynamicParams = false;
export function generateStaticParams() {
  return SITE_LANGS.filter((l) => l !== "en").map((lang) => ({ lang }));
}

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props) {
  const { lang } = await params;
  return isSiteLang(lang) && lang !== "en" ? voteMetadata(lang) : {};
}

export default async function LocalVote({ params }: Props) {
  const { lang } = await params;
  if (!isSiteLang(lang) || lang === "en") notFound();
  const tr = serverTr(lang);
  return <GuestVote before={{ lang, title: tr("You’re invited to vote"), lead: tr("Tap your answer and type your name. No app, no sign-up.") }} />;
}
