"use client";
import { Card } from "@astryxdesign/core/Card";
import { Grid } from "@astryxdesign/core/Grid";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Table, proportional, type TableColumn } from "@astryxdesign/core/Table";
import { Token } from "@astryxdesign/core/Token";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import { glyph } from "@/components/ui/glyph";
import { LandingAstryx } from "./LandingAstryx";

/*
 * "Why us": the three tools people juggle today, what each leaves undone, and a
 * plain feature matrix. Competitor cells describe their free versions as of
 * December 2026 and only claim what each product is built for.
 */

const swaps = [
  {
    instead: "Instead of the group chat",
    pain: "47 messages, three “maybe”s and still no date.",
    gain: "Everyone taps when they’re free. The overlap shows up by itself, night shifts included.",
  },
  {
    instead: "Instead of a Doodle for every plan",
    pain: "You guess the options first, then chase people to vote.",
    gain: "Polls start from times people are actually free, close on a date, and land in the calendar.",
  },
  {
    instead: "Instead of a separate app for money",
    pain: "Costs live in one app, plans in another, the list on the fridge.",
    gain: "The plan, the shopping list, the chores and the bill share one private space.",
  },
];

const icons = ["users", "poll", "wallet"] as const;
const tones = ["purple", "orange", "teal"] as const;

type Has = "yes" | "some" | "no";
type Row = { id: string; what: string; us: Has; chat: Has; doodle: Has; split: Has };
const rows: Row[] = [
  { id: "free", what: "See when everyone is free, nights too", us: "yes", chat: "no", doodle: "some", split: "no" },
  { id: "poll", what: "Date polls that end in a calendar plan", us: "yes", chat: "some", doodle: "yes", split: "no" },
  { id: "home", what: "Shared shopping list and chores", us: "yes", chat: "no", doodle: "no", split: "no" },
  { id: "money", what: "Split costs, fewest payments to settle", us: "yes", chat: "no", doodle: "no", split: "yes" },
  { id: "one", what: "All of it in one private space per group", us: "yes", chat: "no", doodle: "no", split: "no" },
];

function Mark({ has }: { has: Has }) {
  return (
    <HStack justify="center">
      {has === "yes" && <><Icon icon={glyph("checkCircle")} color="success" size="lg" /><VisuallyHidden>Yes</VisuallyHidden></>}
      {has === "some" && <Text type="supporting" color="secondary">Partly</Text>}
      {has === "no" && <><Text color="disabled" aria-hidden>–</Text><VisuallyHidden>No</VisuallyHidden></>}
    </HStack>
  );
}

const columns: TableColumn<Row>[] = [
  { key: "what", header: "", width: proportional(2.4, { minWidth: 120 }), renderCell: (r) => <Text weight="semibold" textWrap="pretty">{r.what}</Text> },
  { key: "us", header: <HStack justify="center"><Token label="WeCanWhen" color="purple" size="lg" /></HStack>, align: "center", renderCell: (r) => <Mark has={r.us} /> },
  { key: "chat", header: "Group chat", align: "center", renderCell: (r) => <Mark has={r.chat} /> },
  { key: "doodle", header: "Doodle", align: "center", renderCell: (r) => <Mark has={r.doodle} /> },
  { key: "split", header: "Splitwise", align: "center", renderCell: (r) => <Mark has={r.split} /> },
];

const tools: { key: "us" | "chat" | "doodle" | "split"; name: string }[] = [
  { key: "us", name: "WeCanWhen" }, { key: "chat", name: "Group chat" }, { key: "doodle", name: "Doodle" }, { key: "split", name: "Splitwise" },
];
const word: Record<Has, string> = { yes: "yes", some: "partly", no: "no" };

/** Phones: the same matrix as one block per row, each tool a coloured token. */
function PhoneMatrix() {
  return (
    <VStack gap={5}>
      {rows.map((r) => (
        <VStack key={r.id} gap={2}>
          <Text weight="semibold" textWrap="pretty">{r.what}</Text>
          <HStack gap={1.5} wrap="wrap">
            {tools.map((t) => (
              <Token
                key={t.key}
                label={r[t.key] === "some" ? `${t.name} · partly` : t.name}
                description={`${t.name}: ${word[r[t.key]]}`}
                color={r[t.key] === "yes" ? (t.key === "us" ? "purple" : "green") : r[t.key] === "some" ? "yellow" : "gray"}
                icon={r[t.key] === "yes" ? <Icon icon={glyph("check")} /> : r[t.key] === "no" ? <Icon icon={glyph("x")} /> : undefined}
              />
            ))}
          </HStack>
        </VStack>
      ))}
    </VStack>
  );
}

export function WhyUs() {
  return (
    <LandingAstryx>
      <VStack gap={6}>
        <Grid columns={{ minWidth: 280, max: 3, repeat: "fit" }} gap={4}>
          {swaps.map((s, i) => (
            <Card key={s.instead} padding={5} elevation="low">
              <VStack gap={3}>
                <HStack gap={2} vAlign="center">
                  <Icon icon={glyph(icons[i])} color={tones[i]} size="lg" />
                  <Heading level={3}>{s.instead}</Heading>
                </HStack>
                <Text color="secondary" textWrap="pretty" hasStrikethrough>{s.pain}</Text>
                <HStack gap={2} vAlign="start">
                  <Icon icon={glyph("sparkles")} color="accent" size="md" />
                  <Text weight="semibold" textWrap="pretty">{s.gain}</Text>
                </HStack>
              </VStack>
            </Card>
          ))}
        </Grid>
        <div className="lp-why-wide">
          <Card padding={0} elevation="low">
            <Table data={rows} columns={columns} idKey="id" density="spacious" />
          </Card>
        </div>
        <div className="lp-why-narrow">
          <Card padding={5} elevation="low"><PhoneMatrix /></Card>
        </div>
        <Text type="supporting" color="secondary" textWrap="pretty">
          Compared with the free versions of each, December 2026. Doodle and Splitwise are trademarks of their owners; we’re not affiliated with them.
        </Text>
      </VStack>
    </LandingAstryx>
  );
}
