"use client";
import type { ComponentProps } from "react";
import { Avatar } from "@astryxdesign/core/Avatar";
import { avatarSrc } from "@/lib/avatars";
import { faceHue } from "@/lib/domain/faceHue";
import { memberAvatar, memberName, ME, type State } from "@/lib/store";

/**
 * A person's face: their picture, or their initials in a colour of their own (WCW-220). Every
 * set of initials used to be the same grey circle, so a row of people said nothing at a glance.
 */
export function Face({ s, id, ...rest }: { s: State; id: string } & Omit<ComponentProps<typeof Avatar>, "name" | "src">) {
  return <Avatar name={memberName(s, id)} src={avatarSrc(memberAvatar(s, id))} data-face={faceHue(s.spaces, ME, id)} {...rest} />;
}
