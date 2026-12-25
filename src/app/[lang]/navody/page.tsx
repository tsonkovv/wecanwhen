import { GuideList } from "@/components/guides/GuidePage";
import { guideListMeta } from "@/lib/guides/meta";

// Guides exist in Czech and English only (WCW-D147): the one language here is Czech.
export const dynamicParams = false;
export const generateStaticParams = () => [{ lang: "cs" }];
export const metadata = guideListMeta("cs");

export default function CzechGuides() {
  return <GuideList lang="cs" />;
}
