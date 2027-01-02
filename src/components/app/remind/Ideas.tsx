"use client";
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useAdd } from "@/components/app/add/AddSheet";
import { glyph } from "@/components/ui/glyph";
import { Tile } from "@/components/ui/kit";
import { Swap } from "@/components/ui/Swap";
import { ABOUT, type About } from "@/lib/domain/remind";
import { tr } from "@/lib/i18n";
import { haptic } from "@/lib/prefs";
import { ABOUT_LOOK, aboutText, openIdeas, type ReminderIdea } from "@/lib/remindText";

/** One tap opens the form with everything filled in but the date. */
export function IdeaButton({ idea }: { idea: ReminderIdea }) {
  const add = useAdd();
  return <Button variant="secondary" label={tr(idea.title)} onClick={() => { haptic("tap"); add("reminder", { idea: idea.id }); }} />;
}

/** Everything people tend to forget: pick a topic, tap an idea. What is on the list already is left out (WCW-224). */
export function Ideas({ have }: { /** titles on the list now */ have: string[] }) {
  const add = useAdd();
  const [topic, setTopic] = useState<About>("car");
  const own = openIdeas(have).filter((i) => i.about === topic);
  return (
    <Card padding={4} data-testid="reminder-ideas">
      <VStack gap={4}>
        <div className="idea-topics" role="group" aria-label={tr("Topics")}>
          {ABOUT.map((a) => {
            const look = ABOUT_LOOK[a];
            return (
              <button type="button" key={a} className="idea-topic" aria-pressed={a === topic} onClick={() => { haptic("tap"); setTopic(a); }}>
                <Tile hue={look.hue}><Icon icon={glyph(look.icon)} /></Tile>
                <span className="idea-topic-name">{aboutText(a)}</span>
              </button>
            );
          })}
          <button type="button" className="idea-topic" onClick={() => { haptic("tap"); add("reminder"); }}>
            <span className="tile tile-md idea-topic-own" aria-hidden="true"><Icon icon={glyph("plus")} /></span>
            <span className="idea-topic-name">{tr("Your own")}</span>
          </button>
        </div>
        <Swap id={topic}>
          {own.length
            ? <HStack gap={2} wrap="wrap" role="group" aria-label={aboutText(topic)}>{own.map((i) => <IdeaButton key={i.id} idea={i} />)}</HStack>
            : <Text color="secondary">{tr("All of these are on your list.")}</Text>}
        </Swap>
      </VStack>
    </Card>
  );
}
