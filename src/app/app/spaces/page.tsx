"use client";
import { peopleCount } from "@/lib/counts";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AvatarGroup } from "@astryxdesign/core/AvatarGroup";
import { Avatar } from "@astryxdesign/core/Avatar";
import { avatarSrc } from "@/lib/avatars";
import { FormSheet } from "@/components/ui/FormSheet";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { List, ListItem } from "@astryxdesign/core/List";
import { SelectableCard } from "@astryxdesign/core/SelectableCard";
import { SelectableCardGroup } from "@astryxdesign/core/SelectableCardGroup";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { SpaceBadge } from "@/components/app/SpaceBadge";
import { glyph } from "@/components/ui/glyph";
import { PageHeader } from "@/components/ui/kit";
import { canCreateSharedSpace, PLAN_LIMITS, type SpaceKind } from "@/lib/domain/entitlements";
import { ActionError, actions, memberAvatar, ownedSharedCount, spaceMemberCap, useAppState, ME } from "@/lib/store";

const kindLabel: Record<SpaceKind, string> = { personal: "Personal", couple: "Couple", household: "Home", family: "Family", friends: "Friends", travel: "Trip", custom: "Custom" };
const kindHint: Partial<Record<SpaceKind, string>> = { couple: "You and your partner", household: "Flatmates, family home", family: "Parents, kids, grandparents", friends: "Your crew", travel: "One trip, everyone going", custom: "Anything else" };

export default function SpacesPage() {
  const s = useAppState()!;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<SpaceKind>("friends");
  const [people, setPeople] = useState("");
  const [err, setErr] = useState("");
  const owned = ownedSharedCount(s);
  const names = people.split(/\n|,/).map((x) => x.trim()).filter(Boolean);
  const cap = spaceMemberCap(s, null);
  const overCap = names.length + 1 > cap;
  const gate = canCreateSharedSpace(owned);

  const create = () => {
    try {
      const id = actions.createSpace(name.trim() || kindLabel[kind], kind, people.split(/\n|,/));
      setOpen(false);
      setName("");
      setPeople("");
      setErr("");
      router.push(`/app/space?id=${id}`);
    } catch (x) {
      setErr(x instanceof ActionError ? x.message : "Couldn’t create the space.");
    }
  };

  return (
    <VStack gap={5}>
      <PageHeader
        title="Spaces"
        subtitle="Each space is private. Nothing moves between spaces."
        end={<Button variant="primary" label="New" icon={<Icon icon={glyph("plus")} />} isDisabled={!gate.allowed} onClick={() => setOpen(true)} />}
      />
      <Card padding={0}>
        <List hasDividers>
          {s.spaces.map((sp) => {
            const openItems = s.tasks.filter((t) => t.spaceId === sp.id && !t.done).length + s.shopping.filter((t) => t.spaceId === sp.id && !t.done).length;
            return (
              <ListItem
                key={sp.id}
                href={`/app/space?id=${sp.id}`}
                startContent={<SpaceBadge space={sp} />}
                label={<Text weight="semibold">{sp.name}</Text>}
                description={`${kindLabel[sp.kind]} · ${sp.kind === "personal" ? "only you" : peopleCount(sp.members.length)}${openItems ? ` · ${openItems} open` : ""}`}
                endContent={
                  sp.kind !== "personal" ? (
                    <AvatarGroup size="sm">{sp.members.slice(0, 4).map((m) => <Avatar key={m.id} name={m.id === ME ? s.profile.name : m.name} src={avatarSrc(memberAvatar(s, m.id))} tooltip={false} />)}</AvatarGroup>
                  ) : undefined
                }
              />
            );
          })}
        </List>
      </Card>
      <Text type="supporting" color="secondary">
        You own {owned} of {PLAN_LIMITS.free.ownedSharedSpaces} shared spaces included in Free: one of up to {PLAN_LIMITS.free.membersPerSharedSpace} people and one of up to {PLAN_LIMITS.free.smallSpaceMembers}.
        {!gate.allowed && " Delete one to create another."}
      </Text>

      <FormSheet isOpen={open} onOpenChange={setOpen} label="New shared space" height="hug" padding={4}>
        <form noValidate onSubmit={(e) => { e.preventDefault(); create(); }}>
          <VStack gap={4}>
            <Heading level={2}>New shared space</Heading>
            <SelectableCardGroup label="Who is it for?" value={kind} onChange={(v: string) => setKind(v as SpaceKind)}>
              {(["couple", "household", "family", "friends", "travel", "custom"] as SpaceKind[]).map((k) => (
                <SelectableCard key={k} value={k} label={kindLabel[k]} padding={3}>
                  <VStack gap={0.5}>
                    <Text weight="semibold">{kindLabel[k]}</Text>
                    <Text type="supporting" color="secondary">{kindHint[k]}</Text>
                  </VStack>
                </SelectableCard>
              ))}
            </SelectableCardGroup>
            {/* The placeholder is the name it gets when left empty (WCW-069). */}
            <TextInput label="Name" value={name} onChange={(v) => { setName(v); setErr(""); }} placeholder={kindLabel[kind]} autoComplete="off" status={err ? { type: "error", message: err } : undefined} />
            <VStack gap={2}>
              <TextInput
                label="People"
                isOptional
                description="Separate names with commas. You can add more later."
                value={people}
                onChange={(v) => { setPeople(v); setErr(""); }}
                placeholder="Sam, Noor, Eli"
                autoComplete="off"
                status={overCap ? { type: "error", message: `Free spaces hold up to ${cap} people, you included. Pro makes room for more.` } : undefined}
              />
              {names.length > 0 && (
                <HStack gap={2} vAlign="center" aria-live="polite">
                  <AvatarGroup size="sm">{[s.profile.name, ...names].slice(0, 6).map((n, i) => <Avatar key={`${i}-${n}`} name={n} tooltip={false} />)}</AvatarGroup>
                  <Text type="supporting" color="secondary">You and {names.length === 1 ? names[0] : `${names.length} others`}</Text>
                </HStack>
              )}
            </VStack>
            <Button type="submit" variant="primary" size="lg" width="100%" label={`Create “${name.trim() || kindLabel[kind]}”`} />
          </VStack>
        </form>
      </FormSheet>
    </VStack>
  );
}
