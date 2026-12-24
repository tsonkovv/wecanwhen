import { Text } from "@astryxdesign/core/Text";

/** A part longer than this (a space's or a plan's name) may break inside; a shorter one never does. */
const WHOLE = 28;

/**
 * A list row's quiet second line as a node. Astryx cuts a plain string
 * description to one line with "…"; on a 320 px phone that hid half of
 * "Home · 2 people · 9 open". Rule (design gate, PR 185): meta wraps, never ends in "…".
 * It wraps between its parts, and a dot never starts or ends a line: "Sat 20 / Dec" left a month
 * on a line of its own (WCW-220). Each part brings its own dot; at the start of a line it sits
 * outside the box, which clips it (shell.css .meta-line).
 * Usage: `<ListItem description={metaLine(text)} />`. `strong`: a line to read before the quiet ones.
 */
export const metaLine = (line?: string | null, strong = false) => {
  if (!line) return undefined;
  return (
    <Text type="supporting" color={strong ? "primary" : "secondary"}>
      <span className="meta-line">
        {line.split(" · ").map((p, i) => (
          <span key={i} className={p.length <= WHOLE ? "meta-part is-whole" : "meta-part"}>{i > 0 && <span className="meta-dot"> · </span>}{p}</span>
        ))}
      </span>
    </Text>
  );
};
