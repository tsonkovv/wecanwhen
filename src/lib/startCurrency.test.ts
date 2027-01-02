import { afterEach, describe, expect, it, vi } from "vitest";
import { startCurrency } from "./startCurrency";

describe("the currency costs start in", () => {
  it("is złoty in Poland and in Polish, once there is one to pick", () => {
    expect(startCurrency("pl", "Europe/Warsaw", true)).toBe("PLN");
    expect(startCurrency("en", "Europe/Warsaw", true)).toBe("PLN");
    expect(startCurrency("pl", "Europe/Prague", true)).toBe("PLN");
    expect(startCurrency("pl", "Europe/Warsaw", false)).toBe("EUR");
  });
  it("and what it was everywhere else", () => {
    expect(startCurrency("cs", "Europe/Prague", true)).toBe("CZK");
    expect(startCurrency("cs", "Europe/Warsaw", true)).toBe("CZK");
    expect(startCurrency("en", "Europe/Prague", true)).toBe("CZK");
    expect(startCurrency("bg", "Europe/Sofia", true)).toBe("EUR");
  });
});

describe("złoty in a build without Drop it in", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });
  const read = async (flag: string) => {
    vi.stubEnv("NEXT_PUBLIC_DROP_IT_IN", flag);
    vi.resetModules();
    const [{ parseQuickExpense }, { parseAmountMinor }] = await Promise.all([import("./domain/quickEntry"), import("./domain/money")]);
    return { cost: parseQuickExpense("Pizza 45 zł", () => 1), amount: parseAmountMinor("45 zł"), kc: parseAmountMinor("120 Kč"), dollars: parseAmountMinor("$12.50") };
  };
  it("isn't read: the database would refuse the cost", async () => {
    const r = await read("");
    expect([r.cost.currency, r.cost.amount, r.amount, r.kc, r.dollars]).toEqual([undefined, undefined, null, 12000, 1250]);
  });
  it("is with it", async () => {
    const r = await read("beta");
    expect([r.cost.currency, r.cost.amount, r.amount, r.kc, r.dollars]).toEqual(["PLN", "45", 4500, 12000, 1250]);
  });
});
