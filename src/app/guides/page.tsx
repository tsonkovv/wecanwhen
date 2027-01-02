import { GuideList } from "@/components/guides/GuidePage";
import { guideListMeta } from "@/lib/guides/meta";

export const metadata = guideListMeta("en");

export default function Guides() {
  return <GuideList lang="en" />;
}
