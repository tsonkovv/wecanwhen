import { notFound } from "next/navigation";
import { JoinPage } from "@/components/app/JoinPage";
import { inviteMetadata } from "@/lib/shareMeta";
import { isSiteLang, SITE_LANGS } from "@/lib/site/t";

// The same page at one address per language, so the preview in the chat speaks the sender's (WCW-257).
export const dynamicParams = false;
export function generateStaticParams() {
  return SITE_LANGS.filter((l) => l !== "en").map((lang) => ({ lang }));
}

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props) {
  const { lang } = await params;
  return isSiteLang(lang) && lang !== "en" ? inviteMetadata(lang) : {};
}

export default async function LocalJoin({ params }: Props) {
  const { lang } = await params;
  if (!isSiteLang(lang) || lang === "en") notFound();
  return <JoinPage />;
}
