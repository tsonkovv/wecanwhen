"use client";
import { useEffect, useState } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Collapsible } from "@astryxdesign/core/Collapsible";
import { HStack } from "@astryxdesign/core/HStack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useGlide } from "@/components/ui/Glide";
import { useUndoToast } from "@/components/ui/kit";
import { APP_VERSION, clearErrors, diagnosticsReport, readErrors, serviceWorkerVersion } from "@/lib/diagnostics";
import { tr, trn } from "@/lib/i18n";
import "@/components/ui/refine.css";

/**
 * You → footer: recent on-device errors, copyable report for support, then the
 * version as a quiet footer line. Progressive disclosure (Hick's law): the tools
 * sit behind "Troubleshooting" and open by themselves when there are errors to report.
 */
export function Diagnostics() {
  const say = useUndoToast();
  const [count, setCount] = useState<number | null>(null);
  const [sw, setSw] = useState<string | null>(null);

  useEffect(() => {
    setCount(readErrors().length); // eslint-disable-line react-hooks/set-state-in-effect -- reads localStorage after hydration
    serviceWorkerVersion().then(setSw);
  }, []);

  const glide = useGlide();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(diagnosticsReport(sw));
      say(tr("Report copied. Paste it into your message to support."));
    } catch {
      say(tr("Couldn’t copy on this browser."));
    }
  };

  return (
    <VStack gap={3} as="section" aria-label={tr("About this version")}>
      <Card>
        <Collapsible
          animatedLayout={glide}
          key={count ? "open" : "closed"}
          defaultIsOpen={!!count}
          trigger={
            <HStack gap={2} vAlign="center">
              <Text weight="semibold">{tr("Troubleshooting")}</Text>
              {count ? <Badge variant="warning" label={trn(count, "{n} error", "{n} errors")} /> : null}
            </HStack>
          }
        >
          <VStack gap={3}>
            <Text type="supporting" color="secondary" textWrap="pretty">
              {count ? `${trn(count, "{n} recent error was logged on this device.", "{n} recent errors were logged on this device.")} ` : ""}
              {tr("If something goes wrong, the app notes the error here, on this device only. Nothing is sent unless you copy the report and send it yourself.")}
            </Text>
            <HStack gap={2}>
              <Button variant="secondary" width="100%" label={tr("Copy diagnostics")} onClick={copy} />
              <Button variant="secondary" width="100%" label={tr("Clear log")} isDisabled={!count} onClick={() => { clearErrors(); setCount(0); say(tr("Error log cleared.")); }} />
            </HStack>
          </VStack>
        </Collapsible>
      </Card>
      <Text type="supporting" color="secondary" className="tnum you-version" data-testid="app-version">
        WeCanWhen · {tr("Version {v}", { v: APP_VERSION })}
      </Text>
    </VStack>
  );
}
