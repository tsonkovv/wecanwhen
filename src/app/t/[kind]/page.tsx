import { PageTools } from "@/components/landing/PageTools";
import { FreeTogether } from "@/components/together/FreeTogether";
import { LINK_KINDS, type LinkKind } from "@/lib/domain/togetherPath";
import { togetherMetadata } from "@/lib/shareMeta";
import "../together.css";
import "../../site.css";

// The same page as /t. Its address says what kind of link it is, so the preview in the chat fits (WCW-263).
export const dynamicParams = false;
export function generateStaticParams() {
  return LINK_KINDS.map((kind) => ({ kind }));
}

export async function generateMetadata({ params }: { params: Promise<{ kind: string }> }) {
  return togetherMetadata("en", (await params).kind as LinkKind);
}

export default function FreeTogetherOfAKind() {
  return <><PageTools /><FreeTogether /></>;
}
