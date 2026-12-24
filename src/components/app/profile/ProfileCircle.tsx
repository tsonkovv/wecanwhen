"use client";
/**
 * Your circle (WCW-223, Plamen 2026-12-24: "better profile visualisation"): your picture with your
 * people standing around it, one half ring per shared space in that space's colour, the closest
 * nearest to you. Tap your picture to change it; the chips under it name the rings and open them.
 */
import type { CSSProperties } from "react";
import Link from "next/link";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Face } from "@/components/ui/Face";
import { glyph } from "@/components/ui/glyph";
import { hueFor } from "@/components/ui/spaceHue";
import { circleOf, seats } from "@/lib/domain/circle";
import { list, tr } from "@/lib/i18n";
import { haptic } from "@/lib/prefs";
import { pressable } from "@/lib/press";
import { partHref } from "@/lib/settingParts";
import { spaceLabel } from "@/lib/spaceName";
import { ME, memberName, type State } from "@/lib/store";
import "./profile.css";

const at = ({ x, y }: { x: number; y: number }, i: number) => ({ "--x": x.toFixed(4), "--y": y.toFixed(4), "--i": i }) as CSSProperties;

export function ProfileCircle({ s }: { s: State }) {
  const { rings, isAlone } = circleOf(s.spaces, ME);
  const shown = rings.length ? rings : [{ id: "me", kind: "personal" as const, people: [], more: 0 }];
  const people = rings.flatMap((r) => r.people);
  return (
    <div className="circle" data-testid="profile-circle">
      <div className="circle-stage" data-rings={shown.length} style={{ "--n": shown.length } as CSSProperties}>
        <div role={people.length ? "img" : undefined} aria-label={people.length ? tr("You plan with {names}", { names: list(people.map((id) => memberName(s, id))) }) : undefined} aria-hidden={people.length ? undefined : true}>
          <span className="circle-rings">
            {shown.map((r, i) => <span key={r.id} className={`circle-ring hue-${hueFor(r.kind)}`} style={{ "--i": i } as CSSProperties} />)}
          </span>
          {rings.flatMap((r, i) => seats(r.people.length + (r.more ? 1 : 0), i).map((seat, n) => (
            <span key={`${r.id}-${n}`} className="circle-seat" style={at(seat, i)}>
              {r.people[n] ? <Face s={s} id={r.people[n]} size={36} tooltip={false} /> : <span className="circle-more tnum">+{r.more}</span>}
            </span>
          )))}
        </div>
        {isAlone && <Link href="/app/spaces" className="circle-seat circle-invite" style={at({ x: 0, y: 1 }, 0)} aria-label={tr("Invite someone to a space")} {...pressable} onClick={() => haptic("tap")}><Icon icon={glyph("plus")} /></Link>}
        <Link href={partHref("picture")} className="circle-me" aria-label={tr("Change your picture")} {...pressable} onClick={() => haptic("tap")}>
          <Face s={s} id={ME} size={96} tooltip={false} />
          <span className="circle-badge" aria-hidden><Icon icon={glyph("camera")} size="sm" /></span>
        </Link>
      </div>
    </div>
  );
}

/** The rings by name: each opens its space. */
export function CircleSpaces({ s }: { s: State }) {
  const shared = s.spaces.filter((x) => x.kind !== "personal");
  if (!shared.length) return null;
  return (
    <HStack gap={2} className="circle-spaces" role="list" aria-label={tr("Spaces")}>
      {shared.map((x) => (
        <span key={x.id} role="listitem">
          <Link href={`/app/space?id=${encodeURIComponent(x.id)}`} className="circle-space" {...pressable} onClick={() => haptic("tap")}>
            <span className={`swatch-dot hue-${hueFor(x.kind)}`} aria-hidden />{spaceLabel(x)}
          </Link>
        </span>
      ))}
    </HStack>
  );
}
