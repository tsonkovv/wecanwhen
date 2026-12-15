"use client";
/**
 * A small moment in a toast's leading slot (WCW-100): the toast says what landed,
 * the mark beside it draws it. Static artwork from src/lib/moments.ts only, never
 * anything typed, so the inner HTML is safe.
 */
import type { ReactNode } from "react";
import { markSvg, type MomentKind } from "@/lib/moments";

export function MomentMark({ kind }: { kind: Exclude<MomentKind, "event"> }) {
  return <span className={`moment-mark moment-${kind}`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: markSvg(kind) }} />;
}

/** A toast body led by its kind's mark. */
export function withMark(kind: MomentKind | null | undefined, body: ReactNode): ReactNode {
  if (!kind || kind === "event") return body;
  return <span className="toast-with-mark"><MomentMark kind={kind} /><span>{body}</span></span>;
}
