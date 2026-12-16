"use client";
/**
 * A small moment in a toast's leading slot (WCW-100): the toast says what landed,
 * the mark beside it draws it, first big above the toast, then flown into place. Static artwork from src/lib/moments.ts only, never
 * anything typed, so the inner HTML is safe.
 */
import { useEffect, useRef, type ReactNode } from "react";
import { flyToMark, markSvg, type MomentKind } from "@/lib/moments";

export function MomentMark({ kind }: { kind: Exclude<MomentKind, "event"> }) {
  // Plays big where the eye is, then settles into this slot (flyToMark).
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => { if (ref.current) flyToMark(kind, ref.current); }, [kind]);
  return <span ref={ref} className={`moment-mark moment-${kind}`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: markSvg(kind) }} />;
}

/** A toast body led by its kind's mark. */
export function withMark(kind: MomentKind | null | undefined, body: ReactNode): ReactNode {
  if (!kind || kind === "event") return body;
  return <span className="toast-with-mark"><MomentMark kind={kind} /><span>{body}</span></span>;
}
