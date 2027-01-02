/**
 * An answer given where the thing itself is (Who's in, the poll) counts like one tapped on the card, when somebody had
 * asked for it (Wave 1, WCW-259). Call it before the answer is stored. A vote through a link happens in the voter's own
 * browser and isn't counted.
 */
import { cloudEnabled } from "./cloud/client";
import { waitingForMe, type AskKind } from "./domain/asks";
import { getState } from "./store";
import { countWave1 } from "./togetherCount";

export function countIfAsked(kind: AskKind, id: string): void {
  if (waitingForMe(getState(), Date.now(), cloudEnabled).some((v) => v.ask.kind === kind && v.ask.items[0] === id)) countWave1("partner_answered");
}
