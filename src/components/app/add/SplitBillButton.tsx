"use client";
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { glyph } from "@/components/ui/glyph";
import { tr } from "@/lib/i18n";
import type { Space } from "@/lib/store";
import { useAdd } from "./AddSheet";

/** Under "Add a cost" while somebody is alone in a space (WCW-244). With others there every cost asks how it is split, so it goes. */
export function SplitBillButton({ sp, stay }: { sp: Space; /** Saving doesn't leave this page (see AddOptions). */ stay?: true }) {
  const add = useAdd();
  if (sp.kind === "personal" || sp.members.length > 1) return null;
  return <Button variant="secondary" size="lg" width="100%" label={tr("Split a bill")} icon={<Icon icon={glyph("users")} />} onClick={() => add("expense", { spaceId: sp.id, inSpace: true, split: true, stay })} />;
}
