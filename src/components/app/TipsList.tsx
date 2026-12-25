"use client";
import "./tips.css";
import { useEffect, useSyncExternalStore } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { List, ListItem } from "@astryxdesign/core/List";
import { Switch } from "@astryxdesign/core/Switch";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { HoldMenu, MoreButton, holdKey, swipeFor, type ItemAction } from "@/components/ui/ItemMenu";
import { MomentMark } from "@/components/ui/MomentMark";
import { PageHeader, SectionHeader, Tile } from "@/components/ui/kit";
import { useToast } from "@/components/ui/toast";
import { glyph } from "@/components/ui/glyph";
import { startSteps, tipFits, triedCount, type TipDef } from "@/lib/domain/tips";
import { GOOD_TO_KNOW, START_STEPS, TIPS } from "@/lib/tipContent";
import { ME, useAppState } from "@/lib/store";
import { onTipDone, setTipsOff, showTipsAgain, touchScreen, useTips } from "@/lib/tips";
import { activeLang, useI18n } from "@/lib/i18n";
import { moment } from "@/lib/moments";
import { haptic } from "@/lib/prefs";
import { TipDemo } from "./TipDemo";

const noSubscribe = () => () => {};
const practiceKey = (id: string) => `practice-${id}`;

/**
 * Tips (WCW-106): every hidden feature in one place, and a safe spot to try the
 * gestures. The rows here are real: holding one opens the real menu, swiping one
 * really swipes (nothing is deleted, it's practice). Trying one counts, the row
 * gets the "done" seal, and the count at the top goes up. Below: features worth
 * knowing, each a row that opens it. Then the switch for tips as you go.
 */
export function TipsList() {
  const { tr, trn } = useI18n();
  const s = useTips();
  const app = useAppState();
  // First steps, ticked from the person's own data as they happen (WCW-106).
  const steps = app ? startSteps({
    marked: app.availability.filter((a) => a.memberId === ME).length,
    plans: app.events.length,
    joined: app.spaces.some((sp) => sp.members.some((m) => m.id !== ME && m.account)),
    listed: app.tasks.length + app.shopping.length,
  }) : [];
  const stepsDone = steps.filter((x) => x.done).length;
  const toast = useToast();
  // A touch screen, read on the client only (the static page assumes one).
  const touch = useSyncExternalStore(noSubscribe, touchScreen, () => true);

  // Doing it here draws the seal on the row that was tried.
  useEffect(() => onTipDone((id) => {
    const row = document.querySelector(`[data-hold-key="${practiceKey(id)}"]`);
    if (row) moment("done", row);
  }), []);

  const fits = { touch, english: activeLang() === "en" };
  const tips = TIPS.filter((t) => tipFits(t, fits));
  const here = tips.filter((t) => t.id === "hold" || t.id === "swipe");
  const elsewhere = tips.filter((t) => !here.includes(t));
  const { tried, total } = triedCount(TIPS, s, fits);
  const known = GOOD_TO_KNOW.filter((g) => !g.englishOnly || fits.english);

  const practice: ItemAction[] = [
    { id: "edit", label: tr("Edit"), icon: "pencil", onSelect: () => haptic("tap") },
    { id: "delete", label: tr("Delete"), icon: "trash", isDestructive: true, confirms: true, onSelect: () => haptic("tap") },
  ];
  const bodyOf = (t: TipDef) => tr(!fits.touch && t.bodyMouse ? t.bodyMouse : t.body);
  const art = (t: TipDef) => (
    <span className="tip-art" aria-hidden>
      {s.tried.includes(t.id) ? <MomentMark kind="done" /> : t.demo ? <TipDemo kind={t.demo} /> : null}
    </span>
  );
  const state = (t: TipDef) => (s.tried.includes(t.id) ? tr("Tried") : tr("Not tried yet"));

  return (
    <VStack gap={6}>
      <PageHeader back title={tr("Tips")} />
      <Text color="secondary" textWrap="pretty">{tr("Small things that make WeCanWhen quicker. Each one shows once, right where you need it. Try them here any time.")}</Text>

      {steps.length > 0 && stepsDone < steps.length && (
        <VStack gap={3} as="section" aria-labelledby="start-h">
          <SectionHeader id="start-h" title={tr("First steps")} action={<Text type="supporting" color="secondary" hasTabularNumbers aria-live="polite">{trn(steps.length, "{done} of {n} done", "{done} of {n} done", { done: stepsDone })}</Text>} />
          <Card padding={0}>
            <List aria-label={tr("First steps")}>
              {steps.map((x) => {
                const c = START_STEPS[x.id];
                return (
                  <ListItem
                    key={x.id}
                    href={c.href}
                    startContent={x.done ? <Tile hue="green"><Icon icon={glyph("check")} /></Tile> : <Tile hue="purple"><Icon icon={glyph(c.icon)} /></Tile>}
                    label={<Text weight="semibold" color={x.done ? "secondary" : undefined}>{tr(c.title)}</Text>}
                    description={x.done ? undefined : <Text type="supporting" color="secondary" textWrap="pretty">{tr(c.body)}</Text>}
                    aria-description={x.done ? tr("Done") : tr("Not done yet")}
                    endContent={<Icon icon="chevronRight" color="secondary" />}
                  />
                );
              })}
            </List>
          </Card>
        </VStack>
      )}

      <VStack gap={3} as="section" aria-labelledby="try-h">
        <SectionHeader id="try-h" title={tr("Try them here")} action={<Text type="supporting" color="secondary" hasTabularNumbers aria-live="polite">{trn(total, "{tried} of {n} tried", "{tried} of {n} tried", { tried })}</Text>} />
        <Card padding={0}>
          <HoldMenu actionsFor={() => practice} label={() => tr("Practice row")}>
            <List aria-label={tr("Practice")}>
              {here.map((t) => (
                <ListItem
                  key={t.id}
                  itemKey={practiceKey(t.id)}
                  {...holdKey(practiceKey(t.id))}
                  swipe={t.id === "swipe" ? swipeFor(practiceKey(t.id), practice) : undefined}
                  startContent={art(t)}
                  label={<Text weight="semibold">{tr(t.title)}</Text>}
                  description={<Text type="supporting" color="secondary" textWrap="pretty">{bodyOf(t)}</Text>}
                  aria-description={state(t)}
                  endContent={t.id === "hold" ? <MoreButton label={tr("More for the practice row")} actions={practice} /> : undefined}
                />
              ))}
            </List>
          </HoldMenu>
          {elsewhere.length > 0 && (
            <List aria-label={tr("Tips on other screens")}>
              {elsewhere.map((t) => (
                <ListItem
                  key={t.id}
                  href={t.on ?? "/app"}
                  startContent={art(t)}
                  label={<Text weight="semibold">{tr(t.title)}</Text>}
                  description={<Text type="supporting" color="secondary" textWrap="pretty">{t.place && `${tr(t.place)} · `}{bodyOf(t)}</Text>}
                  aria-description={state(t)}
                  endContent={<Icon icon="chevronRight" color="secondary" />}
                />
              ))}
            </List>
          )}
        </Card>
      </VStack>

      <VStack gap={3} as="section" aria-labelledby="know-h">
        <SectionHeader id="know-h" title={tr("Good to know")} />
        <Card padding={0}>
          <List aria-label={tr("Good to know")}>
            {known.map((g) => (
              <ListItem
                key={g.id}
                href={g.href}
                startContent={<Tile hue="purple"><Icon icon={glyph(g.icon)} /></Tile>}
                label={<HStack gap={2} vAlign="center"><Text weight="semibold">{tr(g.title)}</Text>{g.pro && <span className="no-shrink"><Badge label={tr("Pro")} /></span>}</HStack>}
                description={<Text type="supporting" color="secondary" textWrap="pretty">{tr(g.body)}</Text>}
                endContent={<Icon icon="chevronRight" color="secondary" />}
              />
            ))}
          </List>
        </Card>
      </VStack>

      <VStack gap={3} as="section" aria-labelledby="as-h">
        <SectionHeader id="as-h" title={tr("As you go")} />
        <Card padding={4}>
          <VStack gap={4}>
            <Switch
              label={tr("Show tips as I go")}
              description={tr("A short tip the first time something useful is on screen.")}
              value={!s.off}
              onChange={(on) => { haptic("tap"); setTipsOff(!on); }}
              labelSpacing="spread"
              labelPosition="start"
            />
            <HStack>
              <Button variant="secondary" label={tr("Show tips again")} onClick={() => { showTipsAgain(); haptic("tap"); toast({ body: tr("Tips will show again as you go.") }); }} />
            </HStack>
          </VStack>
        </Card>
      </VStack>
    </VStack>
  );
}
