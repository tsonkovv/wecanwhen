import { describe, expect, it } from "vitest";
import { fold, searchHelp } from "./helpSearch";

const items = [
  { id: "cancel", title: "Jak zrušit Pro?", text: "Otevři prostor a klepni na Spravovat platby." },
  { id: "refund", title: "Can I get a refund?", text: "Cancel before the renewal date." },
  { id: "rota", title: "How do I put in my shifts?", text: "Paint your rota." },
];

describe("help search", () => {
  it("ignores accents and case", () => {
    expect(fold("Zrušit PRO!")).toBe("zrusit pro");
    expect(searchHelp(items, "zrusit").map((x) => x.id)).toEqual(["cancel"]);
  });
  it("needs every word and ranks title matches first", () => {
    expect(searchHelp(items, "cancel").map((x) => x.id)).toEqual(["refund"]);
    expect(searchHelp(items, "rota shifts").map((x) => x.id)).toEqual(["rota"]);
    expect(searchHelp(items, "rota refund")).toEqual([]);
    const two = [{ id: "a", title: "Other", text: "pro" }, { id: "b", title: "Pro", text: "" }];
    expect(searchHelp(two, "pro").map((x) => x.id)).toEqual(["b", "a"]);
  });
  it("returns everything for an empty query", () => {
    expect(searchHelp(items, "  ").length).toBe(3);
  });
});
