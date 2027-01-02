import { notFound } from "next/navigation";
import { GuidePage } from "@/components/guides/GuidePage";
import { GUIDES, guideBySlug } from "@/lib/guides";
import { guideMeta } from "@/lib/guides/meta";

// The helpful guides in English (WCW-240, WCW-D147). In Czech: /cs/navody.
export const dynamicParams = false;
export const generateStaticParams = () => GUIDES.map((g) => ({ slug: g.en.slug }));

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  const guide = guideBySlug("en", (await params).slug);
  return guide ? guideMeta(guide, "en") : {};
}

export default async function EnglishGuide({ params }: Props) {
  const guide = guideBySlug("en", (await params).slug);
  if (!guide) notFound();
  return <GuidePage guide={guide} lang="en" />;
}
