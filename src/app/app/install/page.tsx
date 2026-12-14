import type { Metadata } from "next";
import { VStack } from "@astryxdesign/core/VStack";
import { InstallHelp } from "@/components/InstallHelp";
import { PageHeader } from "@/components/ui/kit";
export const metadata: Metadata = { title: "Install" };
export default function InstallPage() {
  return (
    <VStack gap={5}>
      <PageHeader title="Put WeCanWhen on your home screen" subtitle="Opens full screen like any app. No app store, no download size, works offline." />
      <InstallHelp />
    </VStack>
  );
}
