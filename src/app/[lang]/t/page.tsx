import { notFound } from "next/navigation";
import { FreeTogether } from "@/components/together/FreeTogether";
import { serverTr } from "@/lib/i18n/server";
import { BRAND } from "@/lib/brand";
import { togetherMetadata } from "@/lib/shareMeta";
import { isSiteLang, SITE_LANGS } from "@/lib/site/t";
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
  const tr = serverTr(lang);
  // What the page says before its script runs, in the link's language.
  return (
    <FreeTogether
      before={{
        lang,
        title: tr("When are we both free?"),
        lead: tr("Got a link from someone? Tap when you’re usually free and see your overlap."),
        promises: [tr("Answer in 10 seconds"), tr("No account, no app"), tr("Their times stay hidden until you answer")],
        open: tr("Open app"),
        openShort: tr("button, short for Open app|Open"),
        foot: tr("Your week stays inside the link. {brand} stores nothing about it. {privacy}").replace("{brand}", BRAND.name).replace("{privacy}", "").trim(),
        privacy: tr("Privacy"),
      }}
    />
  );
}
