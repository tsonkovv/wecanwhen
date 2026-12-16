import { notFound } from "next/navigation";
import { Landing } from "@/components/landing/Landing";
import { landingMetadata } from "@/lib/site/meta";
import { isSiteLang, SITE_LANGS } from "@/lib/site/t";
import "@astryxdesign/core/reset.css";
import "@astryxdesign/core/astryx.css";
import "../landing.css";
import "../motion.css";

// The landing in Czech, Polish, Ukrainian and Bulgarian (/cs, /pl, /uk, /bg), built at export time.
export const dynamicParams = false;
export function generateStaticParams() {
  return SITE_LANGS.filter((l) => l !== "en").map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return isSiteLang(lang) ? landingMetadata(lang) : {};
}

export default async function LocalLanding({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isSiteLang(lang) || lang === "en") notFound();
  return <Landing lang={lang} />;
}
