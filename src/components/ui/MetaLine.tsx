import { Text } from "@astryxdesign/core/Text";

/**
 * A list row's quiet second line as a node. Astryx cuts a plain string
 * description to one line with "…"; on a 320 px phone that hid half of
 * "Home · 2 people · 9 open". Rule (design gate, PR 185): meta wraps, never ends in "…".
 * Usage: `<ListItem description={metaLine(text)} />`.
 */
export const metaLine = (line?: string) => (line ? <Text type="supporting" color="secondary">{line}</Text> : undefined);
