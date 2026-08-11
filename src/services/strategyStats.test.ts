import { describe, expect, it } from "vitest";
import { computeStrategyStats, consistencyScore, maxDrawdown, radarPoints } from "./strategyStats";
import type { Trade } from "@/types/db";

function makeTrade(partial: Partial<Trade>): Trade {
  return {
    id: "t1",
    user_id: "u1",
    account_id: null,
    source: "manual",
    import_key: null,
    symbol: "AAPL",
    asset_class: "stock",
    multiplier: 1,
    option_expiry: null,
    option_strike: null,
    option_right: null,
    entry_legs: null,
    exit_legs: null,
    direction: "long",
    status: "closed",
    strategy: "Breakout",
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
    commission: 0,
    risk_amount: 50,
    pnl: 100,
    notes: null,
    created_at: "",
    updated_at: "",
    ...partial,
  };
}

describe("maxDrawdown", () => {
  it("finds the deepest peak-to-trough fall of cumulative P/L", () => {
    const trades = [
      makeTrade({ id: "a", exit_date: "2026-01-05", pnl: 100 }), // cum 100 (peak)
      makeTrade({ id: "b", exit_date: "2026-01-06", pnl: -80 }), // cum 20
      makeTrade({ id: "c", exit_date: "2026-01-07", pnl: -50 }), // cum -30 (dd -130)
      makeTrade({ id: "d", exit_date: "2026-01-08", pnl: 200 }), // cum 170
    ];
    expect(maxDrawdown(trades)).toBe(-130);
  });

  it("is 0 when equity only rises", () => {
    const trades = [
      makeTrade({ id: "a", exit_date: "2026-01-05", pnl: 50 }),
      makeTrade({ id: "b", exit_date: "2026-01-06", pnl: 60 }),
    ];
    expect(maxDrawdown(trades)).toBe(0);
  });
});

describe("consistencyScore", () => {
  it("penalizes one-trade concentration", () => {
    const spread = [
      makeTrade({ id: "a", pnl: 50 }),
      makeTrade({ id: "b", pnl: 50 }),
      makeTrade({ id: "c", pnl: 50 }),
      makeTrade({ id: "d", pnl: 50 }),
    ];
    expect(consistencyScore(spread)).toBe(75); // biggest win = 25% of gross
    const concentrated = [makeTrade({ id: "a", pnl: 100 })];
    expect(consistencyScore(concentrated)).toBe(0);
  });
  it("null without winners", () => {
    expect(consistencyScore([makeTrade({ pnl: -10 })])).toBeNull();
  });
});

describe("computeStrategyStats + radarPoints", () => {
  const labels = {
    winRate: "WR",
    profitFactor: "PF",
    avgWinLoss: "WL",
    recovery: "RF",
    drawdown: "DD",
    consistency: "C",
  };

  it("computes the card metrics", () => {
    const trades = [
      makeTrade({ id: "a", exit_date: "2026-01-05", pnl: 100 }),
      makeTrade({ id: "b", exit_date: "2026-01-06", pnl: -50 }),
      makeTrade({ id: "c", status: "open", pnl: null, exit_date: null, exit_price: null }),
    ];
    const s = computeStrategyStats(trades);
    expect(s.tradeCount).toBe(3);
    expect(s.closedCount).toBe(2);
    expect(s.wins).toBe(1);
    expect(s.losses).toBe(1);
    expect(s.winRate).toBeCloseTo(0.5);
    expect(s.profitFactor).toBeCloseTo(2);
    expect(s.avgWinLoss).toBeCloseTo(2);
    expect(s.maxDrawdown).toBe(-50);
    expect(s.recoveryFactor).toBeCloseTo(1);
    expect(s.totalPnl).toBe(50);
  });

  it("normalizes radar axes to 0-100 with 3x caps", () => {
    const s = computeStrategyStats([
      makeTrade({ id: "a", exit_date: "2026-01-05", pnl: 300 }),
      makeTrade({ id: "b", exit_date: "2026-01-06", pnl: -30 }),
    ]);
    const points = radarPoints(s, labels);
    const byAxis = Object.fromEntries(points.map((p) => [p.axis, p.value]));
    expect(byAxis.WR).toBe(50);
    expect(byAxis.PF).toBe(100); // PF 10 capped at 3
    expect(byAxis.WL).toBe(100);
    expect(points.every((p) => p.value >= 0 && p.value <= 100)).toBe(true);
  });
});
