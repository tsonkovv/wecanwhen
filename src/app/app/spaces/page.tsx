"use client";
import { peopleCount } from "@/lib/counts";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AvatarGroup } from "@astryxdesign/core/AvatarGroup";
import { Avatar } from "@astryxdesign/core/Avatar";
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
import { Face } from "@/components/ui/Face";
import { faceAt } from "@/lib/domain/faceHue";
import { glyph } from "@/components/ui/glyph";
import { PageHeader } from "@/components/ui/kit";
import { canCreateSharedSpace, PLAN_LIMITS, type SpaceKind } from "@/lib/domain/entitlements";
import { msg, useI18n } from "@/lib/i18n";
import { ActionError, actions, ownedSharedCount, spaceCapText, spaceMemberCap, useAppState } from "@/lib/store";
import { countFunnelStep } from "@/lib/togetherCount";
import { offerPro } from "@/lib/proTriggers";
import { Banner } from "@astryxdesign/core/Banner";
import { metaLine } from "@/components/ui/MetaLine";
import { todayISO } from "@/lib/dates";
import { spaceLabel } from "@/lib/spaceName";
import { spaceNext } from "@/lib/spaceNext";
import { resting } from "@/lib/domain/remind";

const kindLabel: Record<SpaceKind, string> = { personal: msg("Personal"), couple: msg("Couple"), household: msg("Home"), family: msg("Family"), friends: msg("Friends"), travel: msg("Trip"), custom: msg("Custom") };
const kindHint: Partial<Record<SpaceKind, string>> = { couple: msg("You and your partner"), household: msg("Flatmates, family home"), family: msg("Parents, kids, grandparents"), friends: msg("Your crew"), travel: msg("One trip, everyone going"), custom: msg("Anything else") };

export default function SpacesPage() {
  const s = useAppState()!;
  const router = useRouter();
  const { tr, trc, trn } = useI18n();
  // "Home" is also the home screen in Settings, so the space kind has its own context.
  const kindName = (k: SpaceKind) => (k === "household" ? trc("space", "Home") : tr(kindLabel[k]));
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
  const today = todayISO();
  // At the Free cap "New" still works: it says why and what to do instead of sitting greyed out (WCW-201/202).
  const [capHit, setCapHit] = useState(false);
  const onNew = () => {
    if (gate.allowed) { setOpen(true); return; }
    countFunnelStep("limit_hit_space_cap");
    setCapHit(true);
    offerPro("space_cap", null, 300); // WCW-202: the registry decides whether the Pro way out may show

  };

  const create = () => {
    try {
      const id = actions.createSpace(name.trim() || kindName(kind), kind, people.split(/\n|,/));
      setOpen(false);
      setName("");
      setPeople("");
      setErr("");
      router.push(`/app/space?id=${id}`);
    } catch (x) {
      setErr(x instanceof ActionError ? x.message : tr("Couldn’t create the space."));
    }
  };

  return (
    <VStack gap={5}>
      <PageHeader
        title={tr("Spaces")}
        subtitle={tr("Each space is private. Nothing moves between spaces.")}
        end={<Button variant="primary" label={tr("New")} icon={<Icon icon={glyph("plus")} />} onClick={onNew} />}
      />
      {capHit && !gate.allowed && <div role="status"><Banner status="info" title={spaceCapText()} /></div>}
      <Card padding={0}>
        <List hasDividers>
          {s.spaces.map((sp) => {
            const openItems = s.tasks.filter((t) => t.spaceId === sp.id && !t.done && !resting(t, today)).length + s.shopping.filter((t) => t.spaceId === sp.id && !t.done).length;
            const label = spaceLabel(sp);
            const kind = kindName(sp.kind) === label ? "" : kindName(sp.kind);
            const who = sp.kind !== "personal" ? peopleCount(sp.members.length) : kind ? tr("only you") : tr("Only you");
            return (
              <ListItem
                key={sp.id}
                href={`/app/space?id=${sp.id}`}
                startContent={<SpaceBadge space={sp} />}
                label={<Text weight="semibold">{label}</Text>}
                // What comes next in it, then who and how much (WCW-226). "Home" isn't said twice.
                description={
                  <VStack gap={0.5}>
                    {metaLine(spaceNext(s, sp.id, today), true)}
                    {metaLine([kind, who, openItems > 0 && trn(openItems, "{n} open", "{n} open")].filter(Boolean).join(" · "))}
                  </VStack>
                }
                endContent={
                  sp.kind !== "personal" ? (
                    <AvatarGroup size="sm" className="few-faces">{sp.members.slice(0, 4).map((m) => <Face key={m.id} s={s} id={m.id} tooltip={false} />)}</AvatarGroup>
                  ) : undefined
                }
              />
            );
          })}
        </List>
      </Card>
      <Text type="supporting" color="secondary">
        {tr("You own {owned} of {total} shared spaces included in Free: one of up to {big} people and one of up to {small}.", { owned, total: PLAN_LIMITS.free.ownedSharedSpaces, big: PLAN_LIMITS.free.membersPerSharedSpace, small: PLAN_LIMITS.free.smallSpaceMembers })}
        {!gate.allowed && ` ${tr("Delete one to create another.")}`}
      </Text>

      <FormSheet isOpen={open} onOpenChange={setOpen} label={tr("New shared space")} height="hug" padding={4}>
        <form noValidate onSubmit={(e) => { e.preventDefault(); create(); }}>
          <VStack gap={4}>
            <Heading level={2}>{tr("New shared space")}</Heading>
            <SelectableCardGroup label={tr("Who is it for?")} value={kind} onChange={(v: string) => setKind(v as SpaceKind)}>
              {(["couple", "household", "family", "friends", "travel", "custom"] as SpaceKind[]).map((k) => (
                <SelectableCard key={k} value={k} label={kindName(k)} padding={3}>
                  <VStack gap={0.5}>
                    <Text weight="semibold">{kindName(k)}</Text>
                    <Text type="supporting" color="secondary">{kindHint[k] && tr(kindHint[k])}</Text>
                  </VStack>
                </SelectableCard>
              ))}
            </SelectableCardGroup>
            {/* The placeholder is the name it gets when left empty (WCW-069). */}
            <TextInput label={tr("Name")} value={name} onChange={(v) => { setName(v); setErr(""); }} placeholder={kindName(kind)} autoComplete="off" status={err ? { type: "error", message: err } : undefined} />
            <VStack gap={2}>
              <TextInput
                label={tr("People")}
                isOptional
                description={tr("Separate names with commas. You can add more later.")}
                value={people}
                onChange={(v) => { setPeople(v); setErr(""); }}
                placeholder={tr("Sam, Noor, Eli")}
                autoComplete="off"
                status={overCap ? { type: "error", message: tr("Free spaces hold up to {cap} people, you included. Pro makes room for more.", { cap }) } : undefined}
              />
              {names.length > 0 && (
                <HStack gap={2} vAlign="center" aria-live="polite">
                  <AvatarGroup size="sm">{[s.profile.name, ...names].slice(0, 6).map((n, i) => <Avatar key={`${i}-${n}`} name={n} data-face={faceAt(i)} tooltip={false} />)}</AvatarGroup>
                  <Text type="supporting" color="secondary">{names.length === 1 ? tr("You and {name}", { name: names[0] }) : trn(names.length, "You and {n} other", "You and {n} others")}</Text>
                </HStack>
              )}
            </VStack>
            <Button type="submit" variant="primary" size="lg" width="100%" label={tr("Create “{name}”", { name: name.trim() || kindName(kind) })} />
          </VStack>
        </form>
      </FormSheet>
    </VStack>
  );
}
