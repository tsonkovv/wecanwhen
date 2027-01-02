"use client";
import { useLayoutEffect, useRef, useState } from "react";
import { Avatar } from "@astryxdesign/core/Avatar";
import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { ProLock } from "@/components/today/ProPrompt";
import { glyph } from "@/components/ui/glyph";
import { DAY_PRINTS, avatarArt, avatarSrc, isProAvatar, type AvatarArt } from "@/lib/avatars";
import { NIGHT_PRINTS } from "@/lib/avatarsNight";
import { pressable } from "@/lib/press";
import { haptic } from "@/lib/prefs";
import { actions, useAppState } from "@/lib/store";
import { useTodayPro } from "@/lib/todayPro";
import { useI18n } from "@/lib/i18n";

/**
 * Pick a drawn portrait as your picture (WCW-107). Everyone in your spaces sees it
 * where your name appears. "Initials" goes back to the letters.
 * The night prints are part of Pro (WCW-218): without it, a tap tries one on in a
 * portrait above them, for your eyes only, next to the way to Pro. A picture picked while on
 * Pro stays after Pro ends (WCW-D132). The server has the last word.
 * The pick answers with a small settle of the big portrait (transform only, off with
 * reduced motion) and a select haptic.
 */
export function AvatarPicker() {
  const { tr } = useI18n();
  const s = useAppState();
  const pro = useTodayPro();
  const [bump, setBump] = useState(0);
  const [tries, setTries] = useState(0);
  const [tryOn, setTryOn] = useState<string>();
  const box = useRef<HTMLDivElement>(null);
  // The rows open on your own picture, wherever in them it is.
  useLayoutEffect(() => {
    box.current?.querySelectorAll<HTMLElement>(".avatar-grid").forEach((g) => {
      const on = g.querySelector('[aria-checked="true"]');
      if (on) g.scrollLeft += on.getBoundingClientRect().left - g.getBoundingClientRect().left - (g.clientWidth - on.clientWidth) / 2;
    });
  }, []);
  if (!s) return null;
  const current = s.profile.avatar;
  const name = s.profile.name.trim() || tr("You");
  // Pro can arrive after a tap (the server answers late): then nothing is "tried on" any more.
  const trying = pro ? undefined : avatarArt(tryOn);
  const pick = (id: string | undefined) => {
    setTryOn(undefined);
    if (id === current) return;
    actions.setAvatar(id);
    haptic("select");
    setBump((n) => n + 1);
  };
  const preview = (id: string) => {
    setTryOn(id);
    haptic("tap");
    setTries((n) => n + 1);
  };
  const tile = (a: AvatarArt) => {
    const locked = !pro && isProAvatar(a.id) && a.id !== current;
    return (
      <button key={a.id} type="button" role="radio" aria-checked={current === a.id} className="avatar-option" {...pressable}
        aria-label={locked ? tr("Try on {name}, part of Pro", { name: tr(a.name) }) : tr(a.name)}
        data-locked={locked || undefined} data-trying={trying?.id === a.id || undefined}
        onClick={() => (locked ? preview(a.id) : pick(a.id))}>
        <span className="avatar-option-face">
          <Avatar name={tr(a.name)} src={avatarSrc(a.id)} size={48} tooltip={false} />
          {locked && <span className="avatar-lock" aria-hidden><Icon icon={glyph("lock")} size="xsm" color="inherit" /></span>}
        </span>
        <small>{tr(a.name)}</small>
      </button>
    );
  };
  return (
    <VStack gap={4} ref={box}>
      <HStack gap={3} vAlign="center">
        <span key={bump} className={bump ? "avatar-preview is-picked" : "avatar-preview"}>
          <Avatar name={name} src={avatarSrc(current)} size={64} data-face="you" tooltip={false} />
        </span>
        {/* The ringed tile names the pick; the line here only says who sees it (QA gate: no repeated name). */}
        <Text type="supporting" color="secondary" textWrap="pretty">{tr("People in your spaces see this next to your name.")}</Text>
      </HStack>
      <div className="avatar-grid" role="radiogroup" aria-label={tr("Your picture")}>
        <button type="button" role="radio" aria-checked={!current} className="avatar-option" {...pressable} onClick={() => pick(undefined)}>
          <span className="avatar-option-face"><Avatar name={name} size={48} data-face="you" tooltip={false} /></span>
          <small>{tr("Initials")}</small>
        </button>
        {DAY_PRINTS.map(tile)}
      </div>
      <VStack gap={3}>
        <HStack gap={2} vAlign="center" hAlign="between">
          <Text weight="semibold" id="night-prints">{tr("Night prints")}</Text>
          {!pro && <ProLock />}
        </HStack>
        {/* Right above the prints, so the try-on is in view where you tap; always there, so nothing jumps. */}
        {!pro && (
          <HStack gap={3} vAlign="center">
            <span key={tries} className={tries ? "avatar-preview is-picked" : "avatar-preview"} data-testid="try-on">
              <Avatar name={name} src={avatarSrc(trying?.id ?? current)} size={64} data-face="you" tooltip={false} />
            </span>
            <VStack gap={2}>
              <Text type="supporting" color="secondary" textWrap="pretty" role="status">
                {trying ? tr("Only you see this for now.")
                  : isProAvatar(current) ? tr("Your night print stays yours. If you change it, picking one again needs Pro.")
                  : tr("Tap one to try it on.")}
              </Text>
              <HStack><Button variant="secondary" size="md" label={tr("See Pro")} href="/app/pro" /></HStack>
            </VStack>
          </HStack>
        )}
        <div className="avatar-grid" role="radiogroup" aria-labelledby="night-prints">{NIGHT_PRINTS.map(tile)}</div>
      </VStack>
    </VStack>
  );
}
