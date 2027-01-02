import type { ReactNode } from "react";
import { Icon } from "@/components/Icon";

export type PlanId = "free" | "pro" | "life";

/**
 * One plan as a card (WCW-D135): name, price, what it means in a line, and its button are always
 * there, so on a phone all three plans can be taken in at once. "What you get" opens the rest
 * under them, one plan at a time. On a wide screen the three stand side by side, all open, and
 * that button is gone (landing.css).
 */
export function PlanCard({ id, more, open, onOpen, className, anchor, head, go, children }: {
  id: PlanId; more: string; open: boolean; onOpen: (id: PlanId | null) => void; className?: string; anchor?: string; head: ReactNode; go: ReactNode; children: ReactNode;
}) {
  return (
    <article id={anchor} className={`lp-plan ${className ?? ""}`} data-open={open || undefined}>
      <div className="lp-plan-head">{head}</div>
      <div className="lp-plan-acts">
        <button type="button" className="lp-plan-more" aria-expanded={open} aria-controls={`plan-${id}`} onClick={() => onOpen(open ? null : id)}>{more}<Icon name="chevronDown" size={16} /></button>
        {go}
      </div>
      <div id={`plan-${id}`} className="lp-plan-body"><div className="lp-plan-in">{children}</div></div>
    </article>
  );
}
