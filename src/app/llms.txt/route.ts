import { llmsTxt } from "@/lib/agents/llms";

// /llms.txt (WCW-264): the website in one plain file for AI agents.
export const dynamic = "force-static";
export const GET = () => new Response(llmsTxt(), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
