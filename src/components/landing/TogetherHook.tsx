"use client";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { AppScreen } from "./AppScreen";
import { LandingAstryx } from "./LandingAstryx";

const steps = [
  { t: "Tap when you’re free", d: "Mornings, afternoons, evenings, nights. Thirty seconds." },
  { t: "Send one link", d: "WhatsApp, iMessage, anywhere. They answer in the browser." },
  { t: "See your overlap", d: "The evenings you’re both free light up. Add one to the calendar." },
];

/** Free Together (/t) as the hook: the no-app, no-sign-up first taste of WeCanWhen. */
export function TogetherHook() {
  return (
    <LandingAstryx>
      <section id="together" className="lp-section" aria-labelledby="together-h">
        <div className="lp-together-hook">
        <VStack gap={5} className="lp-together-copy">
          <HStack>
            <Token label="New · no app, no sign-up" color="green" size="lg" icon={<Icon icon={glyph("sparkles")} />} />
          </HStack>
          <Heading level={2} id="together-h" type="display-2" textWrap="balance">
            Send one link. See when you’re both free.
          </Heading>
          <Text type="large" color="secondary" textWrap="pretty">
            Free Together is the fastest way to answer “when are you free?”. Your person doesn’t need the app or an account, and your week never leaves the link.
          </Text>
          <VStack gap={3} as="ol" className="lp-together-steps">
            {steps.map((s, i) => (
              <HStack key={s.t} as="li" gap={3} vAlign="start">
                <Text weight="bold" size="2xl" color="accent" hasTabularNumbers aria-hidden>{i + 1}</Text>
                <VStack gap={0.5}>
                  <Text weight="semibold">{s.t}</Text>
                  <Text color="secondary">{s.d}</Text>
                </VStack>
              </HStack>
            ))}
          </VStack>
          <HStack gap={3} wrap="wrap">
            <Button label="Make my free-time link" href="/t" variant="primary" size="lg" endContent={<Icon icon={glyph("arrowRight")} />} />
            <Button label="Or plan with your whole group" href="/app" variant="secondary" size="lg" />
          </HStack>
        </VStack>
        <HStack className="lp-together-art" aria-hidden>
          <AppScreen name="together-pick" alt="" className="lp-screen-back" />
          <AppScreen name="together-result" alt="" className="lp-screen-front" />
        </HStack>
        </div>
      </section>
    </LandingAstryx>
  );
}
