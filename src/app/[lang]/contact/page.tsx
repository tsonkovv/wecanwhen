import { notFound } from "next/navigation";
import { ContactPage, contactMetadata } from "@/components/landing/ContactPage";
import { isSiteLang, SITE_LANGS } from "@/lib/site/t";

// Contact in Czech, Polish, Ukrainian and Bulgarian (WCW-264), built at export time.
export const dynamicParams = false;
export function generateStaticParams() {
  return SITE_LANGS.filter((l) => l !== "en").map((lang) => ({ lang }));
}

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props) {
  const { lang } = await params;
  return isSiteLang(lang) && lang !== "en" ? contactMetadata(lang) : {};
}

export default async function LocalContact({ params }: Props) {
  const { lang } = await params;
  if (!isSiteLang(lang) || lang === "en") notFound();
  return <ContactPage lang={lang} />;
}
