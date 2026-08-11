import { describe, expect, it } from "vitest";
import { classifyRegime, computeBreadthSeries } from "./breadth";

// Tiny synthetic market: 3 tickers over 6 trading days.
function buildCloses(series: Record<string, number[]>, days: string[]) {
  const closes = new Map<string, Map<string, number>>();
  days.forEach((d, i) => {
    const m = new Map<string, number>();
    for (const [ticker, prices] of Object.entries(series)) {
      if (prices[i] !== undefined) m.set(ticker, prices[i]);
    }
    closes.set(d, m);
  });
  return closes;
}

describe("computeBreadthSeries", () => {
  const days = ["2026-08-03", "2026-08-04", "2026-08-05", "2026-08-06", "2026-08-07", "2026-08-10"];

  it("counts daily ±4% movers against the previous close", () => {
    const closes = buildCloses(
      {
        AAA: [100, 105, 105, 105, 105, 105], // +5% on day 2 only
        BBB: [100, 95, 95, 95, 95, 95], // −5% on day 2 only
        CCC: [100, 101, 101, 101, 101, 101], // never ±4%
      },
      days,
    );
    const rows = computeBreadthSeries(days, closes, new Map());
    expect(rows[0].trade_date).toBe("2026-08-04");
    expect(rows[0].up4).toBe(1);
    expect(rows[0].down4).toBe(1);
    expect(rows[1].up4).toBe(0);
    expect(rows[1].down4).toBe(0);
  });

  it("computes 5-day up/down ratio and the 20% five-day study", () => {
    // AAA rises 5%/day (compounds to +21.6% over 5 sessions); BBB flat.
    const closes = buildCloses(
      {
        AAA: [100, 105, 110.25, 115.76, 121.55, 127.63],
        BBB: [100, 100, 100, 100, 100, 100],
      },
      days,
    );
    const rows = computeBreadthSeries(days, closes, new Map());
    const last = rows[rows.length - 1];
    expect(last.trade_date).toBe("2026-08-10");
    // five up-4% days, zero down-4% days → ratio falls back to the up-sum
    expect(last.ratio5).toBe(5);
    // 127.63 / 100 (five sessions back) = +27.6% ≥ 20%
    expect(last.up20_5).toBe(1);
    expect(last.down20_5).toBe(0);
  });

  it("records SPY and the universe size", () => {
    const closes = buildCloses({ AAA: [100, 101], BBB: [50, 50] }, days.slice(0, 2));
    const spy = new Map([["2026-08-04", 550.5]]);
    const rows = computeBreadthSeries(days.slice(0, 2), closes, spy);
    expect(rows[0].spx).toBe(550.5);
    expect(rows[0].universe).toBe(2);
  });

  it("leaves long-lookback columns null until enough history exists", () => {
    const closes = buildCloses({ AAA: [100, 101] }, days.slice(0, 2));
    const rows = computeBreadthSeries(days.slice(0, 2), closes, new Map());
    expect(rows[0].up25q).toBeNull();
    expect(rows[0].t2108).toBeNull();
  });
});

describe("classifyRegime", () => {
  it("maps ratio pairs onto the three cards", () => {
    expect(classifyRegime({ ratio5: 2.85, ratio10: 1.63 })).toBe("work");
    expect(classifyRegime({ ratio5: 0.8, ratio10: 0.9 })).toBe("fail");
    expect(classifyRegime({ ratio5: 1.2, ratio10: 0.9 })).toBe("selective");
    expect(classifyRegime({ ratio5: null, ratio10: null })).toBe("selective");
  });
});
