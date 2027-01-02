import { agentFacts } from "@/lib/agents/facts";

// /md/facts.json (WCW-264): the public facts in one file, for agents and for the website's own page tools and MCP server.
export const dynamic = "force-static";
export const GET = () => Response.json(agentFacts());
