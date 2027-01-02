import { notFound } from "next/navigation";
import { PageTools } from "@/components/landing/PageTools";
import { FreeTogether } from "@/components/together/FreeTogether";
import { LINK_KINDS, type LinkKind } from "@/lib/domain/togetherPath";
import { togetherMetadata } from "@/lib/shareMeta";
import { isSiteLang, SITE_LANGS } from "@/lib/site/t";
import { togetherBefore } from "@/lib/togetherBefore";
import "../../../t/together.css";
import "../../../site.css";

// /cs/t/result and its like: the kind of link and the sender's language, both only for the preview (WCW-211, WCW-263).
export const dynamicParams = false;
export function generateStaticParams() {
  return SITE_LANGS.filter((l) => l !== "en").flatMap((lang) => LINK_KINDS.map((kind) => ({ lang, kind })));
}

type Props = { params: Promise<{ lang: string; kind: string }> };

export async function generateMetadata({ params }: Props) {
  const { lang, kind } = await params;
  return isSiteLang(lang) && lang !== "en" ? togetherMetadata(lang, kind as LinkKind) : {};
}

export default async function LocalFreeTogetherOfAKind({ params }: Props) {
  const { lang } = await params;
  if (!isSiteLang(lang) || lang === "en") notFound();
  return <><PageTools /><FreeTogether before={togetherBefore(lang)} /></>;
}
