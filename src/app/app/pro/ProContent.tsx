"use client";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Icon } from "@astryxdesign/core/Icon";
import { List, ListItem } from "@astryxdesign/core/List";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { ProOffer } from "@/components/app/ProOffer";
import { glyph } from "@/components/ui/glyph";

// Only what is built and enforced on the server is listed as included (WCW-010).
const included = ["Up to 25 people in the space (Free: 8)", "Everyone in the space benefits, not just you"];
const planned = ["Advanced shift patterns and availability rules", "Meal plans and pantry", "Detailed budgets and exports"];

export function ProContent() {
  return (
    <VStack gap={5}>
      <VStack gap={2} hAlign="center">
        <img src="/brand/icon.svg" alt="" width={64} height={64} />
        <Heading level={1} type="display-3" justify="center">WeCanWhen Pro</Heading>
        <Text color="secondary" justify="center">More room for your people.</Text>
      </VStack>
      <Banner status="info" title="Pay for one space, not per person" description="Pro applies to one shared space you choose, and everyone in it benefits." />
      <Text type="label">Included</Text>
      <Card padding={0}>
        <List hasDividers>
          {included.map((b) => <ListItem key={b} startContent={<Icon icon={glyph("checkCircle")} color="success" />} label={b} />)}
        </List>
      </Card>
      <Text type="supporting" color="secondary">Planned for Pro later: {planned.join(" · ")}.</Text>
      <ProOffer />
      <Button variant="secondary" width="100%" label="Back to Today" href="/app" />
    </VStack>
  );
}
