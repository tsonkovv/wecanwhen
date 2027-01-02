import { describe, expect, it } from "vitest";
import { LEGAL, fact, legalNoIndex, missingLegalFacts } from "./legal";

describe("legal facts", () => {
  it("returns null for a missing fact so the page can leave it out", () => {
    expect(fact("companyName")).toBe(LEGAL.companyName === null ? null : LEGAL.companyName);
    for (const label of missingLegalFacts()) expect(label).not.toMatch(/\[/);
  });
  it("keeps the pages out of search until a lawyer has read them", () => {
    expect(legalNoIndex).toBe(!LEGAL.lawyerReviewed);
  });
});
