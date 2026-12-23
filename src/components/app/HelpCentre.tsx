"use client";
/**
 * Help (WCW-206, Muse queue item 15): short answers to what people ask most,
 * searchable in the reader's language, with the support email at the bottom.
 * Answers live in src/lib/helpContent.ts and must match /terms and /privacy.
 * Nothing typed in the search box leaves the device.
 */
import { useMemo, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Collapsible } from "@astryxdesign/core/Collapsible";
import { Divider } from "@astryxdesign/core/Divider";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { useGlide } from "@/components/ui/Glide";
import { GlideCard } from "@/components/ui/GlideCard";
import { PageHeader, SectionHeader, Tile } from "@/components/ui/kit";
import { glyph } from "@/components/ui/glyph";
import { BRAND } from "@/lib/brand";
import { CALENDAR_IMPORT } from "@/lib/calendarImportFlag";
import { APP_VERSION } from "@/lib/diagnostics";
import { OFFER } from "@/lib/domain/offer";
import { searchHelp } from "@/lib/domain/helpSearch";
import { HELP, HELP_TOPICS, type HelpArticle } from "@/lib/helpContent";
import { useI18n } from "@/lib/i18n";
import { haptic } from "@/lib/prefs";

const shown = HELP.filter((a) => a.when !== "calendarImport" || CALENDAR_IMPORT);

export function HelpCentre() {
  const { tr } = useI18n();
  const [query, setQuery] = useState("");
  const vars = { pro: OFFER.pro.people, mail: BRAND.contactEmail };
  const answer = (a: HelpArticle) => tr(a.a, vars);

  // Search the words people read, in their language, plus the extra search words.
  const found = useMemo(() => {
    const items = shown.map((a) => ({ id: a.id, title: tr(a.q), text: `${tr(a.a, vars)} ${a.words ? tr(a.words) : ""} ${a.words ?? ""}`, a }));
    return searchHelp(items, query).map((x) => x.a);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, tr]);
  const searching = query.trim().length > 0;

  const mailHref = `mailto:${BRAND.contactEmail}?subject=${encodeURIComponent(tr("Help with WeCanWhen"))}&body=${encodeURIComponent(`\n\n—\n${tr("App version {version}", { version: APP_VERSION })}`)}`;

  const glide = useGlide();
  const item = (a: HelpArticle, open = false) => (
    <Collapsible
      animatedLayout={glide}
      key={a.id}
      value={a.id}
      defaultIsOpen={open}
      onOpenChange={(o) => o && haptic("tap")}
      trigger={<Text weight="semibold" textWrap="pretty">{tr(a.q)}</Text>}
    >
      <VStack gap={2} paddingBlockStart={2} paddingBlockEnd={1} data-testid={`help-${a.id}`}>
        <Text color="secondary" textWrap="pretty">{answer(a)}</Text>
        {a.link && <HStack><Button variant="secondary" size="sm" label={tr(a.link.label)} href={a.link.href} /></HStack>}
      </VStack>
    </Collapsible>
  );
  const list = (items: HelpArticle[], openFirst = false) => (
    <GlideCard padding={4}>
      <VStack gap={3}>
        {items.map((a, i) => (
          <VStack gap={3} key={a.id}>
            {i > 0 && <Divider />}
            {item(a, openFirst && i === 0)}
          </VStack>
        ))}
      </VStack>
    </GlideCard>
  );

  return (
    <VStack gap={6}>
      <PageHeader eyebrow={tr("Settings")} title={tr("Help")} />
      <TextInput
        label={tr("Search help")}
        isLabelHidden
        type="search"
        startIcon="search"
        hasClear
        placeholder={tr("Search: cancel, rota, delete…")}
        value={query}
        onChange={setQuery}
        width="100%"
      />

      {searching ? (
        <VStack gap={3} as="section" aria-live="polite" aria-label={tr("Search results")}>
          {found.length > 0 ? list(found, found.length === 1) : (
            <Card variant="muted">
              <EmptyState isCompact title={tr("No answer for that yet")} description={tr("Write to us and a person will answer.")} actions={<Button variant="primary" label={tr("Email support")} href={mailHref} />} />
            </Card>
          )}
        </VStack>
      ) : (
        HELP_TOPICS.map((t) => {
          const items = shown.filter((a) => a.topic === t.id);
          if (!items.length) return null;
          return (
            <VStack gap={3} as="section" aria-labelledby={`help-${t.id}-h`} key={t.id}>
              <SectionHeader id={`help-${t.id}-h`} title={tr(t.title)} />
              {list(items)}
            </VStack>
          );
        })
      )}

      <Card padding={4} variant="muted">
        <HStack gap={3} vAlign="start">
          <Tile hue="purple"><Icon icon={glyph("mail")} /></Tile>
          <VStack gap={2}>
            <Text weight="semibold">{tr("Still stuck?")}</Text>
            <Text type="supporting" color="secondary" textWrap="pretty">{tr("Write to {mail}. A person reads every message. If something broke, add the diagnostics from the You tab.", { mail: BRAND.contactEmail })}</Text>
            <HStack><Button variant="secondary" size="sm" label={tr("Email support")} href={mailHref} /></HStack>
            <Text type="supporting" color="secondary" hasTabularNumbers>{tr("App version {version}", { version: APP_VERSION })}</Text>
          </VStack>
        </HStack>
      </Card>
    </VStack>
  );
}
