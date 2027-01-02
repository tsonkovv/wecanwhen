import { notFound } from "next/navigation";
import { PageTools } from "@/components/landing/PageTools";
import { FreeTogether } from "@/components/together/FreeTogether";
import { togetherMetadata } from "@/lib/shareMeta";
import { isSiteLang, SITE_LANGS } from "@/lib/site/t";
import { togetherBefore } from "@/lib/togetherBefore";
import "../../t/together.css";
import "../../site.css";

// In Czech, Polish, Ukrainian and Bulgarian (WCW-211): same page, link preview in the sender's language.
export const dynamicParams = false;
export function generateStaticParams() {
  return SITE_LANGS.filter((l) => l !== "en").map((lang) => ({ lang }));
}

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props) {
  const { lang } = await params;
  return isSiteLang(lang) && lang !== "en" ? togetherMetadata(lang) : {};
}

export default async function LocalFreeTogether({ params }: Props) {
  const { lang } = await params;
  if (!isSiteLang(lang) || lang === "en") notFound();
  return <><PageTools /><FreeTogether before={togetherBefore(lang)} /></>;
}
