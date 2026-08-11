import { describe, expect, it } from "vitest";
import {
  computeAccountOverview,
  computeStats,
  cumulativePnlSeries,
  dailyNavSeries,
  deriveManualTradeFields,
  mergeNavSnapshots,
  positionSize,
  quarterlyStats,
  tradeR,
  tradeYears,
} from "./stats";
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

describe("quarterlyStats", () => {
  it("buckets closed trades by exit-date quarter with a YTD row", () => {
    const trades = [
      makeTrade({ id: "a", exit_date: "2026-02-10", pnl: 100, risk_amount: 50 }),
      makeTrade({ id: "b", exit_date: "2026-08-08", pnl: -127, risk_amount: 124.5 }),
      makeTrade({ id: "c", exit_date: "2026-09-01", pnl: -50, risk_amount: 50 }),
      makeTrade({ id: "d", exit_date: "2025-12-01", pnl: 999 }), // other year
      makeTrade({ id: "e", status: "open", pnl: null, exit_date: null, exit_price: null }),
    ];
    const rows = quarterlyStats(trades, 2026);
    expect(rows.map((r) => r.label)).toEqual(["Q1", "Q2", "Q3", "Q4", "YTD"]);
    expect(rows[0].trades).toBe(1);
    expect(rows[0].pnl).toBe(100);
    expect(rows[1].trades).toBe(0);
    expect(rows[2].trades).toBe(2);
    expect(rows[2].pnl).toBeCloseTo(-177);
    expect(rows[2].avgLossR).toBeCloseTo((127 / 124.5 + 1) / 2, 2);
    const ytd = rows[4];
    expect(ytd.trades).toBe(3);
    expect(ytd.winRate).toBeCloseTo(1 / 3);
    expect(ytd.pnl).toBeCloseTo(-77);
  });

  it("lists trade years descending including the current year", () => {
    const trades = [
      makeTrade({ id: "a", exit_date: "2025-12-01" }),
      makeTrade({ id: "b", exit_date: "2024-02-01" }),
    ];
    expect(tradeYears(trades, 2026)).toEqual([2026, 2025, 2024]);
  });
});

describe("computeAccountOverview", () => {
  it("computes cash/NAV/PDD at cost basis (spreadsheet semantics)", () => {
    const trades = [
      makeTrade({ id: "a", pnl: -178.05, exit_date: "2026-08-08", risk_amount: 124.5 }),
      makeTrade({
        id: "b",
        status: "open",
        pnl: null,
        exit_date: null,
        exit_price: null,
        entry_price: 50,
        quantity: 20,
        risk_amount: 100,
      }),
    ];
    const o = computeAccountOverview(trades, 10000, 3, 2026);
    // 1R floats with NAV: (10000 − 178.05) × 3%
    expect(o.oneR).toBeCloseTo(294.66);
    expect(o.realizedAll).toBeCloseTo(-178.05);
    expect(o.realizedYtd).toBeCloseTo(-178.05);
    expect(o.openLongCost).toBeCloseTo(1000);
    expect(o.cash).toBeCloseTo(10000 - 178.05 - 1000);
    expect(o.nav).toBeCloseTo(10000 - 178.05);
    expect(o.pdd).toBeCloseTo(100);
    expect(o.pddNav).toBeCloseTo(10000 - 178.05 - 100);
    expect(o.pddPct).toBeCloseTo(100 / 9821.95);
    expect(o.openWithoutStop).toBe(0);
    expect(o.expectancyUsd).toBeCloseTo(-178.05);
  });

  it("short proceeds add to cash and net against equity", () => {
    const trades = [
      makeTrade({
        id: "s",
        status: "open",
        direction: "short",
        pnl: null,
        exit_date: null,
        exit_price: null,
        entry_price: 100,
        quantity: 10,
        risk_amount: null,
        initial_stop: null,
      }),
    ];
    const o = computeAccountOverview(trades, 10000, 3, 2026);
    expect(o.cash).toBeCloseTo(11000);
    expect(o.equityCost).toBeCloseTo(-1000);
    expect(o.nav).toBeCloseTo(10000);
    expect(o.openWithoutStop).toBe(1);
  });
});

describe("computeAccountOverview with prices (mark-to-market)", () => {
  it("marks priced open positions to market and reports unrealized", () => {
    const trades = [
      makeTrade({
        id: "open",
        status: "open",
        pnl: null,
        exit_date: null,
        exit_price: null,
        symbol: "NVDA",
        entry_price: 100,
        quantity: 10,
        risk_amount: 50,
      }),
    ];
    const prices = new Map([["NVDA", 120]]);
    const o = computeAccountOverview(trades, 10000, 3, 2026, prices);
    expect(o.equityMarket).toBeCloseTo(1200);
    expect(o.unrealized).toBeCloseTo(200);
    expect(o.pricedOpenCount).toBe(1);
    expect(o.navMarket).toBeCloseTo(10200); // cash 9000 + market 1200
    expect(o.nav).toBeCloseTo(10000); // cost basis unchanged
    expect(o.oneR).toBeCloseTo(306); // 1R follows market NAV
  });

  it("carries unpriced positions at cost", () => {
    const trades = [
      makeTrade({ id: "open", status: "open", pnl: null, exit_date: null, exit_price: null, symbol: "XYZ" }),
    ];
    const o = computeAccountOverview(trades, 10000, 3, 2026, new Map());
    expect(o.pricedOpenCount).toBe(0);
    expect(o.navMarket).toBeCloseTo(o.nav);
    expect(o.unrealized).toBe(0);
  });
});

describe("mergeNavSnapshots", () => {
  it("overlays snapshot days and recomputes daily change", () => {
    const base = [
      { date: "2026-08-01", nav: 10000, navChangePct: 0, cash: 9000 },
      { date: "2026-08-02", nav: 10000, navChangePct: 0, cash: 9000 },
      { date: "2026-08-03", nav: 10000, navChangePct: 0, cash: 9000 },
    ];
    const merged = mergeNavSnapshots(base, [{ snapshot_date: "2026-08-02", nav: 10200, cash: 9000 }]);
    expect(merged[1].nav).toBe(10200);
    expect(merged[1].navChangePct).toBeCloseTo(0.02);
    // Post-snapshot gap days carry the last snapshot forward (no sawtooth).
    expect(merged[2].nav).toBe(10200);
    expect(merged[2].navChangePct).toBe(0);
  });

  it("returns the base series untouched without snapshots", () => {
    const base = [{ date: "2026-08-01", nav: 10000, navChangePct: 0, cash: 9000 }];
    expect(mergeNavSnapshots(base, [])).toEqual(base);
  });
});

describe("dailyNavSeries", () => {
  it("walks NAV and cash day by day at cost basis", () => {
    const trades = [
      // long 10 @ 100 entered 01-05, exited 01-07 for +98
      makeTrade({
        id: "a",
        entry_date: "2026-01-05",
        entry_price: 100,
        quantity: 10,
        exit_date: "2026-01-07",
        pnl: 98,
      }),
    ];
    const series = dailyNavSeries(trades, 10000, "2026-01-08");
    expect(series).toHaveLength(5); // baseline 01-04 + 01-05 … 01-08
    // Baseline day before the first trade: pure capital
    expect(series[0]).toMatchObject({ date: "2026-01-04", nav: 10000, cash: 10000 });
    // Entry day: NAV unchanged, cash down by cost
    expect(series[1]).toMatchObject({ date: "2026-01-05", nav: 10000, cash: 9000 });
    expect(series[2].navChangePct).toBe(0);
    // Exit day: realized +98 lands, position cost released
    expect(series[3]).toMatchObject({ date: "2026-01-07", nav: 10098, cash: 10098 });
    expect(series[3].navChangePct).toBeCloseTo(98 / 10000);
    expect(series[4].nav).toBe(10098);
  });

  it("returns empty without capital or trades", () => {
    expect(dailyNavSeries([], 10000, "2026-01-08")).toHaveLength(0);
    expect(dailyNavSeries([makeTrade({})], 0, "2026-01-08")).toHaveLength(0);
  });
});

describe("positionSize", () => {
  it("reproduces the sheet's 1R sizing (entry 15, SL 14, 1R 300)", () => {
    const p = positionSize(15, 14, 300, 10000);
    expect(p).not.toBeNull();
    expect(p!.shares).toBe(300);
    expect(p!.riskAmount).toBeCloseTo(300);
    expect(p!.cost).toBeCloseTo(4500);
    expect(p!.capitalPct).toBeCloseTo(0.45);
  });

  it("floors fractional share counts", () => {
    const p = positionSize(75.96, 74.3, 300, 10000);
    expect(p!.shares).toBe(Math.floor(300 / 1.66));
  });

  it("rejects degenerate inputs", () => {
    expect(positionSize(15, 15, 300, 10000)).toBeNull();
    expect(positionSize(0, 14, 300, 10000)).toBeNull();
    expect(positionSize(15, 14, 0, 10000)).toBeNull();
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

  it("applies the contract multiplier for options", () => {
    // 1 contract bought at 2.50, sold at 3.00, ×100 shares/contract
    const d = deriveManualTradeFields({
      direction: "long",
      entry_price: 2.5,
      quantity: 1,
      initial_stop: 2,
      exit_date: "2026-08-08",
      exit_price: 3,
      commission: 0.65,
      multiplier: 100,
    });
    expect(d.risk_amount).toBeCloseTo(50);
    expect(d.pnl).toBeCloseTo(49.35);
  });
});
