"use client";
import { useEffect } from "react";
import type { ModelContext, ToolManager } from "@/lib/agents/pageTools";

type Offers = { toolManager?: ToolManager; modelContext?: ModelContext };

/**
 * Tools for AI agents in the visitor's browser (WebMCP, WCW-264). The tools are loaded only where there is somebody
 * to use them. The place has moved twice: the newest draft has `window.toolManager`, Chrome's documentation
 * `document.modelContext`, older browsers the same on `navigator`. The newest one there gets them.
 */
export function PageTools() {
  useEffect(() => {
    const manager = (window as Offers).toolManager;
    const ctx = manager ? undefined : ((document as Offers).modelContext ?? (navigator as Offers).modelContext);
    if (!manager && !ctx) return;
    const page = new AbortController();
    import("@/lib/agents/pageTools").then((m) => (manager ? m.registerWithManager(manager, page.signal) : m.registerPageTools(ctx!, page.signal))).catch(() => {});
    return () => page.abort();
  }, []);
  return null;
}
