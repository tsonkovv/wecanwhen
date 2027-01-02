import type { ReactNode } from "react";
import { Icon } from "@/components/Icon";

/**
 * A button's words with an arrow after them. A long label (Ukrainian, Bulgarian, Polish) takes two
 * lines on a phone; the no-break space and the word joiner keep the arrow with the last word.
 */
export function Go({ children }: { children: ReactNode }) {
  return <>{children}{"\u00a0\u2060"}<Icon name="arrowRight" size={18} /></>;
}
