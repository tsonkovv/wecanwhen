"use client";
import { useEffect } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { recordError } from "@/lib/diagnostics";
import { DATA_KEY } from "@/lib/hasPlanner";
import { tr } from "@/lib/i18n";

const KEY = DATA_KEY;

/**
 * Error boundary for every /app screen (QA-06). Instead of a dead "Reload",
 * it offers a way out: try again, save a copy of what is stored on this
 * device, or go to You to restore a backup or start fresh. The nav stays.
 */
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => recordError("error", error), [error]);
  // Never leave the launch curtain over an error screen.
  useEffect(() => document.documentElement.setAttribute("data-app-ready", ""), []);

  // Saves the stored data exactly as it is, so nothing depends on the screen that just failed.
  const saveCopy = () => {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(KEY);
    } catch {}
    const blob = new Blob([raw ?? "{}"], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `wecanwhen-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <Card>
      <VStack gap={3}>
        <Heading level={1} type="display-3">{tr("This screen couldn’t open")}</Heading>
        <Text color="secondary">
          {tr("Your data is still on this device. Try again, or save a copy first. In Settings you can restore a backup or, if nothing helps, delete the data on this device and start fresh.")}
        </Text>
        <HStack gap={2} wrap="wrap">
          <Button variant="primary" label={tr("Try again")} onClick={() => retry()} />
          <Button variant="secondary" label={tr("Save a copy of my data")} onClick={saveCopy} />
          <Button variant="ghost" label={tr("Open Settings")} href="/app/you" />
        </HStack>
      </VStack>
    </Card>
  );
}
