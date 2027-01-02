import { describe, expect, it } from "vitest";
import { sharedLetters } from "./letters";

const pieces = (a: string, b: string) => sharedLetters(a, b).map((k) => [...a].slice(k.from, k.from + k.length).join(""));

describe("sharedLetters", () => {
  it("keeps what the two words have in common", () => {
    expect(pieces("Share with Home", "Shared")).toEqual(["Share"]);
    expect(pieces("Vote", "Voted")).toEqual(["Vote"]);
    expect(pieces("Turn on alerts", "Alerts on")).toEqual(["lerts"]);
    expect(pieces("Sign in", "Signing in")).toEqual(["Sign", " in"]);
  });
  it("in every language the app speaks", () => {
    expect(pieces("Sdílet s: Domov", "Sdíleno")).toEqual(["Sdíle"]);
    expect(pieces("Hlasovat", "Hlasováno")).toEqual(["Hlasov"]);
    expect(pieces("Голосувати", "Проголосовано")).toEqual(["олос", "ва"]);
  });
  it("a single letter in both is no reason to fly across", () => {
    expect(pieces("abc", "xaybzc")).toEqual([]);
    expect(pieces("Vote", "Saving…")).toEqual([]);
    expect(pieces("", "Shared")).toEqual([]);
  });
  it("the same word keeps all of itself, and pieces never overlap or cross", () => {
    expect(sharedLetters("Vote", "Vote")).toEqual([{ from: 0, to: 0, length: 4 }]);
    const k = sharedLetters("one two one two", "two one two one");
    k.slice(1).forEach((x, i) => {
      expect(x.from).toBeGreaterThanOrEqual(k[i]!.from + k[i]!.length);
      expect(x.to).toBeGreaterThanOrEqual(k[i]!.to + k[i]!.length);
    });
  });
});
