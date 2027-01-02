import { describe, expect, it } from "vitest";
import { agentFacts } from "./facts";
import { llmsTxt } from "./llms";

describe("llms.txt (WCW-264)", () => {
  const text = llmsTxt();
  const f = agentFacts();

  it("is plain ASCII: the host sends .txt without a character set", () => {
    expect(text.match(/[^\n\x20-\x7e]/g)).toBeNull();
  });

  it("has the llmstxt.org shape: one name, a summary, then sections of links", () => {
    const lines = text.split("\n");
    expect(lines[0]).toBe("# WeCanWhen");
    expect(lines[2]).toBe(`> ${f.summary}`);
    expect(text.match(/^# /gm)).toHaveLength(1);
    expect(text.match(/^## .+/gm)).toEqual(["Use it", "Pages", "Languages", "Help answers", "Machine-readable", "Policies", "Contact"].map((s) => `## ${s}`));
    const sections = text.slice(text.indexOf("## ")).split("\n").filter((l) => l && !l.startsWith("## "));
    // Every line of a list starts with a link, or a reader of the format drops it.
    expect(sections.filter((l) => !/^- \[[^\]]+\]\([^)]+\)(: .+)?$/.test(l))).toEqual([]);
  });

  it("says the same numbers as the facts, and answers every help question", () => {
    for (const n of [f.plans.prices.EUR.proMonthly, f.plans.prices.EUR.proYearly, f.plans.prices.EUR.proYearlyFounding]) expect(text).toContain(`EUR ${n}`);
    expect(text).toContain(f.plans.founding.until);
    expect(text.split("## Help answers")[1].split("## ")[0].match(/^- /gm)).toHaveLength(f.help.length);
    for (const path of ["/index.md", "/cs.md", "/about.md", "/couples-planner.md", "/t)", "/app)", "/md/facts.json", "/mcp)", "/privacy)", "/terms)"]) expect(text).toContain(`https://wecanwhen.app${path}`);
  });
});
