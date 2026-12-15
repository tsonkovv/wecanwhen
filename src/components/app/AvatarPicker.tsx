"use client";
import { useState } from "react";
import { Avatar } from "@astryxdesign/core/Avatar";
import { HStack } from "@astryxdesign/core/HStack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { AVATARS, avatarSrc } from "@/lib/avatars";
import { haptic } from "@/lib/prefs";
import { actions, useAppState } from "@/lib/store";
import { useI18n } from "@/lib/i18n";

/**
 * Pick a drawn portrait as your picture (WCW-107). Everyone in your spaces sees it
 * where your name appears. "Initials" goes back to the letters.
 * The pick answers with a small settle of the big portrait (transform only, off with
 * reduced motion) and a select haptic.
 */
export function AvatarPicker() {
  const { tr } = useI18n();
  const s = useAppState();
  const [bump, setBump] = useState(0);
  if (!s) return null;
  const current = s.profile.avatar;
  const name = s.profile.name.trim() || tr("You");
  const pick = (id: string | undefined) => {
    if (id === current) return;
    actions.setAvatar(id);
    haptic("select");
    setBump((n) => n + 1);
  };
  const chosen = AVATARS.find((a) => a.id === current);
  return (
    <VStack gap={3}>
      <HStack gap={3} vAlign="center">
        <span key={bump} className={bump ? "avatar-preview is-picked" : "avatar-preview"}>
          <Avatar name={name} src={avatarSrc(current)} size={64} tooltip={false} />
        </span>
        <VStack gap={0}>
          <Text weight="semibold">{chosen ? tr(chosen.name) : tr("Initials")}</Text>
          <Text type="supporting" color="secondary" textWrap="pretty">{tr("People in your spaces see this next to your name.")}</Text>
        </VStack>
      </HStack>
      <div className="avatar-grid" role="radiogroup" aria-label={tr("Your picture")}>
        <button type="button" role="radio" aria-checked={!current} className="avatar-option" onClick={() => pick(undefined)}>
          <span className="avatar-option-face"><Avatar name={name} size={48} tooltip={false} /></span>
          <small>{tr("Initials")}</small>
        </button>
        {AVATARS.map((a) => (
          <button key={a.id} type="button" role="radio" aria-checked={current === a.id} className="avatar-option" onClick={() => pick(a.id)}>
            <span className="avatar-option-face"><Avatar name={tr(a.name)} src={avatarSrc(a.id)} size={48} tooltip={false} /></span>
            <small>{tr(a.name)}</small>
          </button>
        ))}
      </div>
    </VStack>
  );
}
