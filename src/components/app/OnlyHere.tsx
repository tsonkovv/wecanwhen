import type { ReactNode } from "react";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { tr } from "@/lib/i18n";

/**
 * Second line of a row nobody else can see (WCW-245): it says so first, then the usual words. On a line of its own
 * that may wrap, as an amount or a button beside it leaves little room on a small phone.
 */
export function OnlyHere({ children }: { children?: ReactNode }) {
  return (
    <VStack gap={0.5}>
      <Text type="supporting" color="primary">{tr("Only on this device")}</Text>
      {children}
    </VStack>
  );
}
