// Stockbee-Market-Monitor-style breadth computations over daily close maps.
// Pure TypeScript — runs in the market-breadth edge function AND under vitest.
//
// All lookbacks are TRADING days (array positions), matching the original
// sheet's daily rows: 5/10-day ratios, 21-day "month", 63-day "quarter",
// 34-day 13% study, 40-day MA for the T2108 approximation.

export interface BreadthRow {
  trade_date: string;
  universe: number;
  up4: number;
  down4: number;
  ratio5: number | null;
  ratio10: number | null;
  up25q: number | null;
  down25q: number | null;
  up25m: number | null;
  down25m: number | null;
  up50m: number | null;
  down50m: number | null;
  up13_34: number | null;
  down13_34: number | null;
  up20_5: number | null;
  down20_5: number | null;
  t2108: number | null;
  spx: number | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Count tickers whose close(now)/close(then) crosses a threshold.
 *  Thresholds are symmetric in PERCENT terms: +25% pairs with −25% (×0.75),
 *  not with ÷1.25 (×0.8). */
function moveCount(
  now: Map<string, number>,
  then: Map<string, number> | undefined,
  factor: number,
  direction: "up" | "down",
): number | null {
  if (!then) return null;
  const downFactor = 2 - factor; // 1.04→0.96, 1.25→0.75, 1.5→0.5
  let count = 0;
  for (const [ticker, close] of now) {
    const base = then.get(ticker);
    if (base === undefined || base <= 0) continue;
    const change = close / base;
    if (direction === "up" ? change >= factor : change <= downFactor) count += 1;
  }
  return count;
}

/**
 * Compute breadth rows for every date with at least one prior trading day.
 * `days` must be ascending trading dates; `closes.get(date)` maps ticker →
 * close for the (already universe-filtered) tickers of that day. `spy` maps
 * date → SPY close.
 */
export function computeBreadthSeries(
  days: string[],
  closes: Map<string, Map<string, number>>,
  spy: Map<string, number>,
): BreadthRow[] {
  const rows: BreadthRow[] = [];
  const up4Series = new Map<string, number>();
  const down4Series = new Map<string, number>();

  const ratioOf = (idx: number, span: number): number | null => {
    if (idx - span + 1 < 1) return null; // need `span` rows that each have a prev day
    let up = 0;
    let down = 0;
    for (let i = idx - span + 1; i <= idx; i++) {
      up += up4Series.get(days[i]) ?? 0;
      down += down4Series.get(days[i]) ?? 0;
    }
    if (down === 0) return up === 0 ? null : round2(up); // avoid /0, mirror sheet behaviour
    return round2(up / down);
  };

  for (let idx = 1; idx < days.length; idx++) {
    const date = days[idx];
    const today = closes.get(date);
    const prev = closes.get(days[idx - 1]);
    if (!today || !prev) continue;

    const up4 = moveCount(today, prev, 1.04, "up") ?? 0;
    const down4 = moveCount(today, prev, 1.04, "down") ?? 0;
    up4Series.set(date, up4);
    down4Series.set(date, down4);

    const back = (n: number) => (idx - n >= 0 ? closes.get(days[idx - n]) : undefined);

    // T2108 approximation: % of universe above its 40-day MA (needs 40 closes).
    let t2108: number | null = null;
    if (idx >= 39) {
      let above = 0;
      let counted = 0;
      for (const [ticker, close] of today) {
        let sum = 0;
        let n = 0;
        for (let i = idx - 39; i <= idx; i++) {
          const c = closes.get(days[i])?.get(ticker);
          if (c === undefined) break;
          sum += c;
          n += 1;
        }
        if (n === 40) {
          counted += 1;
          if (close > sum / 40) above += 1;
        }
      }
      t2108 = counted > 0 ? round2((above / counted) * 100) : null;
    }

    rows.push({
      trade_date: date,
      universe: today.size,
      up4,
      down4,
      ratio5: ratioOf(idx, 5),
      ratio10: ratioOf(idx, 10),
      up25q: moveCount(today, back(63), 1.25, "up"),
      down25q: moveCount(today, back(63), 1.25, "down"),
      up25m: moveCount(today, back(21), 1.25, "up"),
      down25m: moveCount(today, back(21), 1.25, "down"),
      up50m: moveCount(today, back(21), 1.5, "up"),
      down50m: moveCount(today, back(21), 1.5, "down"),
      up13_34: moveCount(today, back(34), 1.13, "up"),
      down13_34: moveCount(today, back(34), 1.13, "down"),
      up20_5: moveCount(today, back(5), 1.2, "up"),
      down20_5: moveCount(today, back(5), 1.2, "down"),
      t2108,
      spx: spy.get(date) ?? null,
    });
  }
  return rows;
}

export type Regime = "work" | "selective" | "fail";

/** The three-card market state from the sheet: both ratios ≥1 → breakouts
 *  work; both <1 → breakouts fail; mixed → be selective. */
export function classifyRegime(row: Pick<BreadthRow, "ratio5" | "ratio10">): Regime {
  if (row.ratio5 === null || row.ratio10 === null) return "selective";
  if (row.ratio5 >= 1 && row.ratio10 >= 1) return "work";
  if (row.ratio5 < 1 && row.ratio10 < 1) return "fail";
  return "selective";
}
