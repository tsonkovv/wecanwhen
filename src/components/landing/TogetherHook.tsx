"use client";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { AppScreen, type ScreenName } from "./AppScreen";
import { LandingAstryx } from "./LandingAstryx";

/*
 * Free Together (/t) as the hook, shown as the real walkthrough: pick your
 * times, send the link, get the card, keep it as a shared space. Every picture
 * is the real screen (scripts/landing-screens.mjs).
 */
const steps: { t: string; d: string; screen?: ScreenName; alt: string }[] = [
  { t: "Tap when you’re free", d: "Mornings, afternoons, evenings, nights. About 30 seconds.", screen: "together-pick", alt: "Free Together: tap the times you’re free this week" },
  { t: "Send one link", d: "WhatsApp, iMessage, anywhere. They answer in the browser: no app, no sign-up.", screen: "together-link", alt: "Your link is ready: send it to your person" },
  { t: "Get your card", d: "The evenings you’re both free light up. Save the picture for your story or the group.", alt: "The shareable Free Together picture: Alex and Sam, 2 evenings together this week, with the week grid" },
  { t: "Keep it together", d: "One tap makes it a shared space. Add your email and a 6-digit code to sync it, invite the others with a link, and plans, votes and lists stay up to date on everyone’s phone.", screen: "together-kept", alt: "Kept in WeCanWhen: both weeks in Find time, with the evenings you share" },
];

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
              Make a card. Send a link. You’re planning together.
            </Heading>
            <Text type="large" color="secondary" textWrap="pretty">
              Free Together is the fastest way to answer “when are you free?”. Friends answer without the app or an account, and when you want more, joining takes an email and a 6-digit code. No passwords.
            </Text>
            <HStack gap={3} wrap="wrap">
              <Button label="Make my free-time link" href="/t" variant="primary" size="lg" endContent={<Icon icon={glyph("arrowRight")} />} />
              <Button label="Or plan with your whole group" href="/app" variant="secondary" size="lg" />
            </HStack>
          </VStack>
          <ol className="lp-walk" aria-label="How Free Together works">
            {steps.map((s, i) => (
              <li key={s.t}>
                {s.screen ? (
                  <AppScreen name={s.screen} alt={s.alt} />
                ) : (
                  <img className="lp-walk-card" src="/images/app/together-card.webp" width={540} height={960} loading="lazy" decoding="async" alt={s.alt} />
                )}
                <HStack gap={2} vAlign="start">
                  <Text weight="bold" size="2xl" color="accent" hasTabularNumbers aria-hidden>{i + 1}</Text>
                  <VStack gap={0.5}>
                    <Text weight="semibold">{s.t}</Text>
                    <Text color="secondary" textWrap="pretty">{s.d}</Text>
                  </VStack>
                </HStack>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </LandingAstryx>
  );
}
