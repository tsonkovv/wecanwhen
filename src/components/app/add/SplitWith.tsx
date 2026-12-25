"use client";
/**
 * Who a cost is split with, for somebody who is alone in a space (WCW-244): a name each, typed right
 * where the cost is. They come into the space together with it, so nobody has to be added first.
 */
import { useId, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { tr } from "@/lib/i18n";
import { haptic } from "@/lib/prefs";
import { uid, type Space, type State } from "@/lib/store";
import { spaceLabel } from "@/lib/spaceName";

export type Newcomer = { id: string; name: string };
export const nobodyYet = (): Newcomer[] => [{ id: uid(), name: "" }];
/** As long as the account keeps it. */
const NAME_MAX = 60;

/** The space as it will be with them, so the form can count on them before anything is saved. */
export const withPeople = (s: State, spaceId: string, people: readonly Newcomer[]): State =>
  people.length ? { ...s, spaces: s.spaces.map((x) => (x.id === spaceId ? { ...x, members: [...x.members, ...people.map((p) => ({ id: p.id, name: p.name.trim() }))] } : x)) } : s;

export function SplitWith({ sp, people, onChange, error, hasAutoFocus, full }: {
  sp: Space;
  people: readonly Newcomer[];
  onChange: (people: Newcomer[]) => void;
  error?: string;
  /** Asked for with a tap just now: ready to type. */
  hasAutoFocus: boolean;
  /** Why this many don't fit into the space, or null. Asked only when somebody wants one more. */
  full: (people: number) => string | null;
}) {
  const label = useId();
  const [noRoom, setNoRoom] = useState<string | null>(null);
  const blank = people.findIndex((x) => !x.name.trim());
  const errorAt = blank < 0 ? people.length - 1 : blank;
  const change = (next: Newcomer[]) => { setNoRoom(null); onChange(next); };
  const more = () => {
    haptic("tap");
    const why = full(people.length + 1);
    if (why) setNoRoom(why); else change([...people, ...nobodyYet()]);
  };
  return (
    <VStack gap={2} role="group" aria-labelledby={label}>
      <Text type="label" id={label}>{tr("Who with?")}</Text>
      {people.map((x, i) => (
        <HStack key={x.id} gap={2} vAlign="start">
          <TextInput
            label={tr("Person {n}", { n: i + 1 })}
            isLabelHidden
            value={x.name}
            onChange={(name) => change(people.map((y) => (y.id === x.id ? { ...y, name: name.slice(0, NAME_MAX) } : y)))}
            placeholder={tr("First name")}
            autoComplete="off"
            enterKeyHint="done"
            onKeyDown={(e) => { if (e.key !== "Enter") return; e.preventDefault(); e.currentTarget.blur(); }}
            width="100%"
            hasAutoFocus={i > 0 || hasAutoFocus}
            status={error && i === errorAt ? { type: "error", message: error } : undefined}
          />
          {people.length > 1 && <IconButton label={tr("Remove {card}", { card: x.name.trim() || tr("Person {n}", { n: i + 1 }) })} variant="ghost" icon={<Icon icon={glyph("x")} />} onClick={() => { haptic("tap"); change(people.filter((y) => y.id !== x.id)); }} />}
        </HStack>
      ))}
      {noRoom ? <Text type="supporting" color="secondary" role="status" textWrap="pretty">{noRoom}</Text>
        : blank < 0 && <HStack><Button variant="ghost" size="sm" label={tr("Add another person")} icon={<Icon icon={glyph("plus")} />} onClick={more} /></HStack>}
      <Text type="supporting" color="secondary" textWrap="pretty">{tr("A name is enough, they don’t need the app. We’ll add them to {space}.", { space: spaceLabel(sp) })}</Text>
    </VStack>
  );
}
