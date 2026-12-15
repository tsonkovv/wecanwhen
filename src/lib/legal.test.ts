import { describe, expect, it } from "vitest";
import { LEGAL, legal, legalDraft, missingLegalFacts } from "./legal";

describe("legal facts", () => {
  it("shows a visible blank for a missing fact instead of inventing one", () => {
    if (LEGAL.companyName === null) expect(legal("companyName")).toBe("[company legal name]");
    else expect(legal("companyName")).toBe(LEGAL.companyName);
  });
  it("keeps the pages in draft while anything is missing or unreviewed", () => {
    if (missingLegalFacts().length > 0 || !LEGAL.lawyerReviewed) expect(legalDraft).toBe(true);
  });
});
