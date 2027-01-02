"use client";
import { useEffect } from "react";
import type { ModelContext } from "@/lib/agents/pageTools";

type Offers = { modelContext?: ModelContext };

/**
 * Tools for AI agents in the visitor's browser (WebMCP, WCW-264). The tools are loaded only where there is somebody
 * to use them. Older browsers have the same thing on `navigator`.
 */
export function PageTools() {
  useEffect(() => {
    const ctx = (document as Offers).modelContext ?? (navigator as Offers).modelContext;
    if (!ctx) return;
    const page = new AbortController();
    import("@/lib/agents/pageTools").then((m) => m.registerPageTools(ctx, page.signal)).catch(() => {});
    return () => page.abort();
  }, []);
  return null;
}
