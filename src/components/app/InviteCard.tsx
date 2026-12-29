"use client";
/**
 * Invitation card (WCW-066): a poll or a plan opens as a card you'd get in the
 * post. Paper stock, a postage-style date stamp set by hand, the time marked
 * with the same lime highlighter as the "It's a plan" share card, and a
 * perforated tear line above the part you answer. It springs out of its
 * envelope with Astryx's own animator, which turns into a fade with Reduce Motion.
 * Only dresses what the poll or plan already holds; voting and Who's in are unchanged.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { useAnimator } from "@astryxdesign/core/hooks";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import type { Hue } from "@/components/ui/spaceHue";
import { seeded, strokePath } from "@/lib/inviteCard";
import { tr } from "@/lib/i18n";
import "./invite-card.css";

export interface Stamp {
  /** "Sat", or "Closes" */
  top: string;
  /** "19" */
  big: string;
  /** "Dec" */
  bottom: string;
}

export function InviteCard({
  seed,
  from,
  hue,
  stamp,
  title,
  when,
  note,
  aside,
  isDecided = false,
  place = "page",
  level = 2,
  children,
}: {
  /** The poll or plan id. */
  seed: string;
  /** The space, or whoever, it comes from. */
  from?: string;
  hue: Hue;
  /** "mark": our own mark, on an invitation that has no date (WCW-257). */
  stamp: Stamp | "mark" | null;
  title: string;
  /** The time line, marked with the highlighter. */
  when?: string;
  /** One quiet line under the time. */
  note?: ReactNode;
  /** A small control at the end of the note line, such as the item menu. */
  aside?: ReactNode;
  /** A decided poll gets a "Decided" postmark across the stamp. */
  isDecided?: boolean;
  /** What the card lies on, so the tear line's notches show that colour. */
  place?: "page" | "sheet";
  /** 1 where the card is what the page is about. */
  level?: 1 | 2;
  /** The part you answer: below the tear line. */
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const animator = useAnimator(ref);
  const tilt = useMemo(() => (seeded(seed)() * 7 - 3.5).toFixed(2), [seed]);
  const stroke = useMemo(() => strokePath(seed, when?.length), [seed, when?.length]);
  // Only a card you haven't opened yet on this visit comes out of its envelope.
  // Seen again (switching tabs, reopening the sheet) it is simply there: a list
  // you check ten times a day must not replay its entrance.
  const [opening, setOpening] = useState(false);

  useEffect(() => {
    const key = `wcw-ic-seen:${seed}`;
    let seen = false;
    try { seen = sessionStorage.getItem(key) === "1"; sessionStorage.setItem(key, "1"); } catch {}
    if (seen || document.documentElement.dataset.motion === "reduced") return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- decided once on mount, from this visit's memory
    setOpening(true);
    // Rises out of the envelope and straightens: Astryx's spring, a fade with Reduce Motion.
    animator.set({ y: 24, rotate: -2, scale: 0.97, opacity: 0 });
    void animator.animate({ y: 0, rotate: 0, scale: 1, opacity: 1 });
  }, [animator, seed]);

  return (
    <div ref={ref} className={`ic ic-on-${place}${opening ? " ic-opening" : ""}`}>
      <Card elevation="med" padding={0} className="ic-paper">
        <div className="ic-face">
          <div className="ic-head">
            <VStack gap={1.5} className="ic-copy">
              {from && (
                <Text type="supporting" color="secondary" className="ic-from">
                  <span className={`ic-dot swatch-dot hue-${hue}`} aria-hidden /> {tr("From {from}", { from })}
                </Text>
              )}
              <Heading level={level} className="ic-title">{title}</Heading>
              {when && (
                <Text weight="semibold" hasTabularNumbers className="ic-when">
                  <svg className="ic-mark" viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden><path d={stroke} /></svg>
                  <span className="ic-when-text">{when}</span>
                </Text>
              )}
              {aside ? (
                // The control ends the note line (WCW-069), never a row of its own.
                <HStack justify="between" vAlign="center" gap={2}>
                  <Text type="supporting" color="secondary" hasTabularNumbers>{note}</Text>
                  {aside}
                </HStack>
              ) : note && stamp !== "mark" && <Text type="supporting" color="secondary" hasTabularNumbers>{note}</Text>}
            </VStack>
            {stamp && (
              <div className="ic-side">
                {stamp && (
                  <span className="ic-stamp-wrap" style={{ ["--ic-tilt" as string]: `${tilt}deg` }} aria-hidden>
                    <span className="ic-stamp">
                      {stamp === "mark" ? (
                        <span className={`ic-stamp-in ic-stamp-mark hue-${hue}`}>
                          {/* eslint-disable-next-line @next/next/no-img-element -- our own small SVG */}
                          <img src="/brand/mark.svg" alt="" width={44} height={37} />
                        </span>
                      ) : (
                        <span className={`ic-stamp-in hue-${hue}`}>
                          <span className="ic-stamp-top">{stamp.top}</span>
                          <span className="ic-stamp-big">{stamp.big}</span>
                          <span className="ic-stamp-bottom">{stamp.bottom}</span>
                        </span>
                      )}
                    </span>
                    {isDecided && <span className="ic-postmark">{tr("Decided")}</span>}
                  </span>
                )}
              </div>
            )}
          </div>
          {/* A sentence, not a date: it takes the whole width, under the stamp too. */}
          {stamp === "mark" && note && <Text type="supporting" color="secondary" display="block" textWrap="pretty" className="ic-line">{note}</Text>}
        </div>
        {children && (
          <>
            <div className="ic-tear" aria-hidden />
            <div className="ic-stub">{children}</div>
          </>
        )}
      </Card>
    </div>
  );
}
