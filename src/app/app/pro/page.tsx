import type { Metadata } from "next";
import { VStack } from "@astryxdesign/core/VStack";
import { BackLink } from "@/components/ui/BackLink";
import { ProContent } from "./ProContent";

export const metadata: Metadata = { title: "Pro" };

export default function ProPage() {
  return (
    <VStack gap={0}>
      <BackLink />
      <ProContent />
    </VStack>
  );
}
