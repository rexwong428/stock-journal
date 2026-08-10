import { describe, expect, it } from "vitest";
import { computeStats, cumulativePnlSeries, deriveManualTradeFields, tradeR } from "./stats";
import type { Trade } from "@/types/db";

function makeTrade(partial: Partial<Trade>): Trade {
  return {
    id: "t1",
    user_id: "u1",
    account_id: null,
    source: "manual",
    import_key: null,
    symbol: "AAPL",
    direction: "long",
    status: "closed",
    strategy: null,
    sector: null,
    currency: "USD",
    fx_rate: 1,
    entry_date: "2026-01-05",
    entry_price: 100,
    quantity: 10,
    initial_stop: 95,
    initial_target: null,
    trailing_stop: null,
    exit_date: "2026-01-10",
    exit_price: 110,
    commission: 2,
    risk_amount: 50,
    pnl: 98,
    notes: null,
    created_at: "",
    updated_at: "",
    ...partial,
  };
}

describe("tradeR", () => {
  it("divides pnl by risk", () => {
    expect(tradeR({ pnl: 100, risk_amount: 50 })).toBe(2);
    expect(tradeR({ pnl: -50, risk_amount: 50 })).toBe(-1);
  });
  it("returns null without risk or pnl", () => {
    expect(tradeR({ pnl: 100, risk_amount: null })).toBeNull();
    expect(tradeR({ pnl: 100, risk_amount: 0 })).toBeNull();
    expect(tradeR({ pnl: null, risk_amount: 50 })).toBeNull();
  });
});

describe("computeStats", () => {
  it("handles the empty case", () => {
    const s = computeStats([]);
    expect(s.closedCount).toBe(0);
    expect(s.winRate).toBeNull();
    expect(s.totalPnl).toBe(0);
  });

  it("computes win rate, averages and expectancy", () => {
    const trades = [
      makeTrade({ id: "a", pnl: 100, risk_amount: 50 }), // +2R win
      makeTrade({ id: "b", pnl: -50, risk_amount: 50 }), // -1R loss
      makeTrade({ id: "c", pnl: 150, risk_amount: 50 }), // +3R win
      makeTrade({ id: "d", status: "open", pnl: null, exit_date: null, exit_price: null }),
    ];
    const s = computeStats(trades);
    expect(s.closedCount).toBe(3);
    expect(s.openCount).toBe(1);
    expect(s.winRate).toBeCloseTo(2 / 3);
    expect(s.avgWinAmount).toBeCloseTo(125);
    expect(s.avgLossAmount).toBeCloseTo(50);
    expect(s.avgWinR).toBeCloseTo(2.5);
    expect(s.avgLossR).toBeCloseTo(1);
    expect(s.expectancyR).toBeCloseTo((2 - 1 + 3) / 3);
    expect(s.profitFactor).toBeCloseTo(250 / 50);
    expect(s.totalPnl).toBeCloseTo(200);
  });

  it("skips R stats for trades without risk while keeping $ stats", () => {
    const trades = [
      makeTrade({ id: "a", pnl: 100, risk_amount: null }),
      makeTrade({ id: "b", pnl: -40, risk_amount: 40 }),
    ];
    const s = computeStats(trades);
    expect(s.avgWinR).toBeNull();
    expect(s.avgLossR).toBeCloseTo(1);
    expect(s.avgWinAmount).toBeCloseTo(100);
    expect(s.expectancyR).toBeCloseTo(-1); // only the risk-tagged trade has an R
  });
});

describe("cumulativePnlSeries", () => {
  it("orders by exit date and accumulates", () => {
    const trades = [
      makeTrade({ id: "b", exit_date: "2026-02-01", pnl: -50 }),
      makeTrade({ id: "a", exit_date: "2026-01-15", pnl: 100 }),
    ];
    const series = cumulativePnlSeries(trades);
    expect(series).toEqual([
      { date: "2026-01-15", cumPnl: 100 },
      { date: "2026-02-01", cumPnl: 50 },
    ]);
  });
});

describe("deriveManualTradeFields", () => {
  it("computes risk from stop distance", () => {
    const d = deriveManualTradeFields({
      direction: "long",
      entry_price: 75.96,
      quantity: 75,
      initial_stop: 74.3,
      exit_date: null,
      exit_price: null,
      commission: 0,
    });
    expect(d.status).toBe("open");
    expect(d.risk_amount).toBeCloseTo(124.5);
    expect(d.pnl).toBeNull();
  });

  it("computes long pnl net of commission when closed", () => {
    const d = deriveManualTradeFields({
      direction: "long",
      entry_price: 75.96,
      quantity: 75,
      initial_stop: 74.3,
      exit_date: "2026-08-08",
      exit_price: 74.28,
      commission: 1,
    });
    expect(d.status).toBe("closed");
    // (74.28 - 75.96) * 75 = -126, minus 1 commission
    expect(d.pnl).toBeCloseTo(-127);
  });

  it("computes short pnl with inverted direction", () => {
    const d = deriveManualTradeFields({
      direction: "short",
      entry_price: 100,
      quantity: 10,
      initial_stop: 105,
      exit_date: "2026-08-08",
      exit_price: 90,
      commission: 2,
    });
    expect(d.risk_amount).toBeCloseTo(50);
    expect(d.pnl).toBeCloseTo(98);
  });
});
