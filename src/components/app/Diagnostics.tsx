"use client";
import { useEffect, useState } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Collapsible } from "@astryxdesign/core/Collapsible";
import { HStack } from "@astryxdesign/core/HStack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { SectionHeader, useUndoToast } from "@/components/ui/kit";
import { APP_VERSION, clearErrors, diagnosticsReport, readErrors, serviceWorkerVersion } from "@/lib/diagnostics";
import "@/components/ui/refine.css";

/**
 * You → About this version: version, recent on-device errors, copyable report for support.
 * Progressive disclosure (Hick's law): the version is always visible, the tools sit behind
 * "Troubleshooting" and open by themselves when there are errors to report.
 */
export function Diagnostics() {
  const say = useUndoToast();
  const [count, setCount] = useState<number | null>(null);
  const [sw, setSw] = useState<string | null>(null);

  useEffect(() => {
    setCount(readErrors().length); // eslint-disable-line react-hooks/set-state-in-effect -- reads localStorage after hydration
    serviceWorkerVersion().then(setSw);
  }, []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(diagnosticsReport(sw));
      say("Report copied. Paste it into your message to support.");
    } catch {
      say("Couldn’t copy on this browser.");
    }
  };

  return (
    <VStack gap={3} as="section" aria-labelledby="diag-h">
      <SectionHeader id="diag-h" title="About this version" />
      <Card>
        <VStack gap={3}>
          <HStack gap={2} vAlign="center" justify="between">
            <Text className="tnum" data-testid="app-version">
              Version {APP_VERSION}
              {count ? ` · ${count} recent ${count === 1 ? "error" : "errors"} logged on this device` : ""}
            </Text>
            {count ? <Badge variant="warning" label={String(count)} /> : null}
          </HStack>
          <Collapsible key={count ? "open" : "closed"} defaultIsOpen={!!count} trigger={<Text weight="semibold">Troubleshooting</Text>}>
            <VStack gap={3}>
              <Text type="supporting" color="secondary" textWrap="pretty">
                If something goes wrong, the app notes the error here, on this device only. Nothing is sent unless you copy the report and send it yourself.
              </Text>
              <HStack gap={2}>
                <Button variant="secondary" width="100%" label="Copy diagnostics" onClick={copy} />
                <Button variant="secondary" width="100%" label="Clear log" isDisabled={!count} onClick={() => { clearErrors(); setCount(0); say("Error log cleared."); }} />
              </HStack>
            </VStack>
          </Collapsible>
        </VStack>
      </Card>
    </VStack>
  );
}
