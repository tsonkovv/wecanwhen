import { notFound } from "next/navigation";
import { GuidePage } from "@/components/guides/GuidePage";
import { GUIDES, guideBySlug } from "@/lib/guides";
import { guideMeta } from "@/lib/guides/meta";

// The helpful guides in Czech (WCW-240, WCW-D147). In English: /guides.
export const dynamicParams = false;
export const generateStaticParams = () => GUIDES.map((g) => ({ lang: "cs", slug: g.cs.slug }));

type Props = { params: Promise<{ lang: string; slug: string }> };

export async function generateMetadata({ params }: Props) {
  const guide = guideBySlug("cs", (await params).slug);
  return guide ? guideMeta(guide, "cs") : {};
}

export default async function CzechGuide({ params }: Props) {
  const guide = guideBySlug("cs", (await params).slug);
  if (!guide) notFound();
  return <GuidePage guide={guide} lang="cs" />;
}
