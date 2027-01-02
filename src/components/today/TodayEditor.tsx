"use client";
/** Arrange Today (WCW-057): which cards, in which order. How it moves is in ui/ArrangeCards.tsx. */
import { Text } from "@astryxdesign/core/Text";
import { ArrangeCards, type CardLook } from "@/components/ui/ArrangeCards";
import { list, tr } from "@/lib/i18n";
import { WIDGET_META, WIDGETS, type TodayLayout, type Widget } from "@/lib/todayLayout";

const WIDGET_LOOK: Record<Widget, CardLook> = {
  next: { icon: "calendarCheck", hue: "green" },
  day: { icon: "checkCircle", hue: "green" },
  tonight: { icon: "users", hue: "purple" },
  upcoming: { icon: "calendar", hue: "blue" },
  polls: { icon: "poll", hue: "orange" },
  tasks: { icon: "checkCircle", hue: "purple" },
  chores: { icon: "home", hue: "yellow" },
  shopping: { icon: "cart", hue: "blue" },
  balances: { icon: "coins", hue: "green" },
  together: { icon: "link", hue: "pink" },
  shifts: { icon: "clock", hue: "orange" },
  photos: { icon: "camera", hue: "pink" },
  budget: { icon: "coins", hue: "yellow" },
  reminders: { icon: "tag", hue: "purple" },
};
const CARDS = Object.fromEntries(WIDGETS.map((w) => [w, { ...WIDGET_META[w], ...WIDGET_LOOK[w] }])) as Record<Widget, { label: string; hint: string } & CardLook>;

export function TodayEditor({ unavailable, ...props }: {
  layout: TodayLayout;
  unavailable: Widget[];
  onChange: (l: TodayLayout) => void;
  onDone: () => void;
  onReset: () => void;
  isDefault: boolean;
}) {
  return (
    <ArrangeCards
      {...props}
      cards={CARDS}
      unavailable={unavailable}
      title={tr("Arrange Today")}
      intro={tr("Drag the cards into the order you check them. Only you see this, and only on this device.")}
      on={{ title: tr("On Today"), label: tr("On Today, in order") }}
      off={tr("Not on Today")}
      empty={tr("Today is empty")}
    >
      {unavailable.length > 0 && (
        <Text type="supporting" color="secondary">{tr("Switched off in Settings: {cards}.", { cards: list(unavailable.map((w) => tr(WIDGET_META[w].label))) })}</Text>
      )}
    </ArrangeCards>
  );
}
