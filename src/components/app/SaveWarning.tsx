"use client";
import { useEffect, useState } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/HStack";
import { downloadBackup } from "@/lib/backup";
import { tr, useI18n } from "@/lib/i18n";
import { requestPersistentStorage, retrySave, useAppState, useSaveFailed } from "@/lib/store";

/**
 * Tells the user when changes could not be saved on this device (storage full,
 * blocked or a private window) and offers a backup before they are lost. Also
 * asks the browser once to keep this site's storage (QA-07).
 */
export function SaveWarning() {
  const failed = useSaveFailed();
  const onboarded = useAppState()?.profile.onboarded ?? false;
  const [retried, setRetried] = useState(false);
  useI18n();

  useEffect(() => {
    if (onboarded) void requestPersistentStorage();
  }, [onboarded]);

  if (!failed) return null;
  return (
    <div className="save-warning">
      <Banner
        status="error"
        title={tr("Your changes aren’t being saved")}
        description={
          retried
            ? tr("Still can’t save. Download a backup now, then free up storage or leave private browsing and restore it from Settings.")
            : tr("This device’s storage is full or blocked, so anything you change will be lost when you close the app. Download a backup to keep it.")
        }
        endContent={
          <HStack gap={2}>
            <Button variant="secondary" label={tr("Download backup")} onClick={downloadBackup} />
            <Button variant="ghost" label={tr("Try again")} onClick={() => setRetried(!retrySave())} />
          </HStack>
        }
      />
    </div>
  );
}
