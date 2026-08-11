import { describe, expect, it } from "vitest";
import { occOptionId, tradeQuoteKey } from "./quotes";

describe("occOptionId", () => {
  it("matches the OCC format used on IB statements and CBOE chains", () => {
    // IB statement shows this exact contract as 260522C00250000
    expect(occOptionId("NVDA", "2026-05-22", 250, "C")).toBe("NVDA260522C00250000");
    expect(occOptionId("TECK", "2026-09-18", 65, "C")).toBe("TECK260918C00065000");
    expect(occOptionId("spy", "2026-12-18", 512.5, "P")).toBe("SPY261218P00512500");
  });
});

describe("tradeQuoteKey", () => {
  const base = { symbol: "NVDA", option_expiry: null, option_strike: null, option_right: null } as const;
  it("stocks and ETFs quote under their ticker", () => {
    expect(tradeQuoteKey({ ...base, asset_class: "stock" })).toBe("NVDA");
    expect(tradeQuoteKey({ ...base, asset_class: "etf" })).toBe("NVDA");
  });
  it("options quote under their OCC id only when the contract is complete", () => {
    expect(
      tradeQuoteKey({
        symbol: "NVDA",
        asset_class: "option",
        option_expiry: "2026-05-22",
        option_strike: 250,
        option_right: "C",
      }),
    ).toBe("NVDA260522C00250000");
    expect(tradeQuoteKey({ ...base, asset_class: "option" })).toBeNull();
  });
  it("futures and forex never take a quote key (no free source)", () => {
    expect(tradeQuoteKey({ ...base, asset_class: "futures" })).toBeNull();
    expect(tradeQuoteKey({ ...base, asset_class: "forex" })).toBeNull();
  });
});
