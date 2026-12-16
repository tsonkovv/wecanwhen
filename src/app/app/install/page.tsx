import type { Metadata } from "next";
import { VStack } from "@astryxdesign/core/VStack";
import { InstallHeader, InstallHelp } from "@/components/InstallHelp";
export const metadata: Metadata = { title: "Install" };
export default function InstallPage() {
  return (
    <VStack gap={5}>
      <InstallHeader />
      <InstallHelp />
    </VStack>
  );
}
