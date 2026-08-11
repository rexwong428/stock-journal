import type { Trade } from "@/types/db";
import { tradeQuoteKey } from "@/lib/quotes";

export interface TradeStats {
  closedCount: number;
  openCount: number;
  winCount: number;
  lossCount: number;
  winRate: number | null;
  avgWinAmount: number | null;
  avgLossAmount: number | null; // positive magnitude
  avgWinR: number | null;
  avgLossR: number | null; // positive magnitude
  expectancyR: number | null;
  profitFactor: number | null;
  totalPnl: number;
}

/** R-multiple of a closed trade: P/L divided by the dollars initially risked. */
export function tradeR(trade: Pick<Trade, "pnl" | "risk_amount">): number | null {
  if (trade.pnl === null || trade.pnl === undefined) return null;
  if (!trade.risk_amount || trade.risk_amount <= 0) return null;
  return trade.pnl / trade.risk_amount;
}

/** Shares already scaled out of an (open or closed) position. */
export function exitedQty(trade: Pick<Trade, "exit_legs">): number {
  return (trade.exit_legs ?? []).reduce((acc, l) => acc + l.qty, 0);
}

/** Shares still held: total entered − scaled out (0 for closed trades). */
export function remainingQty(
  trade: Pick<Trade, "status" | "quantity" | "exit_legs">,
): number {
  if (trade.status === "closed") return 0;
  return Math.max(0, trade.quantity - exitedQty(trade));
}

export function computeStats(trades: Trade[]): TradeStats {
  const closed = trades.filter((t) => t.status === "closed" && t.pnl !== null);
  const openCount = trades.filter((t) => t.status === "open").length;

  const wins = closed.filter((t) => (t.pnl as number) > 0);
  const losses = closed.filter((t) => (t.pnl as number) < 0);

  const sum = (arr: Trade[]) => arr.reduce((acc, t) => acc + (t.pnl as number), 0);
  const grossWin = sum(wins);
  const grossLoss = Math.abs(sum(losses));

  const winRs = wins.map(tradeR).filter((r): r is number => r !== null);
  const lossRs = losses.map(tradeR).filter((r): r is number => r !== null);

  const avg = (arr: number[]) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);

  const winRate = closed.length ? wins.length / closed.length : null;
  const avgWinR = avg(winRs);
  const avgLossR = avg(lossRs.map(Math.abs));

  // Expectancy in R per trade, over trades that have an R value.
  const allRs = closed.map(tradeR).filter((r): r is number => r !== null);
  const expectancyR = avg(allRs);

  return {
    closedCount: closed.length,
    openCount,
    winCount: wins.length,
    lossCount: losses.length,
    winRate,
    avgWinAmount: wins.length ? grossWin / wins.length : null,
    avgLossAmount: losses.length ? grossLoss / losses.length : null,
    avgWinR,
    avgLossR,
    expectancyR,
    profitFactor: grossLoss > 0 ? grossWin / grossLoss : null,
    totalPnl: sum(closed),
  };
}

export interface QuarterRow {
  label: string; // "Q1"…"Q4" | "YTD"
  trades: number;
  winRate: number | null;
  avgWinR: number | null;
  avgWinAmount: number | null;
  avgLossR: number | null; // positive magnitude
  avgLossAmount: number | null; // positive magnitude
  pnl: number;
}

function toQuarterRow(label: string, trades: Trade[]): QuarterRow {
  const s = computeStats(trades);
  return {
    label,
    trades: s.closedCount,
    winRate: s.winRate,
    avgWinR: s.avgWinR,
    avgWinAmount: s.avgWinAmount,
    avgLossR: s.avgLossR,
    avgLossAmount: s.avgLossAmount,
    pnl: s.totalPnl,
  };
}

/** Q1–Q4 + YTD rows for a year, bucketing closed trades by exit date. */
export function quarterlyStats(trades: Trade[], year: number): QuarterRow[] {
  const closed = trades.filter(
    (t) => t.status === "closed" && t.pnl !== null && t.exit_date && t.exit_date.startsWith(String(year)),
  );
  const byQuarter: Trade[][] = [[], [], [], []];
  for (const t of closed) {
    const month = Number((t.exit_date as string).slice(5, 7));
    byQuarter[Math.min(3, Math.floor((month - 1) / 3))].push(t);
  }
  return [
    ...byQuarter.map((q, i) => toQuarterRow(`Q${i + 1}`, q)),
    toQuarterRow("YTD", closed),
  ];
}

/** Years that have closed trades (for the quarterly year picker), descending. */
export function tradeYears(trades: Trade[], currentYear: number): number[] {
  const years = new Set<number>([currentYear]);
  for (const t of trades) {
    if (t.status === "closed" && t.exit_date) years.add(Number(t.exit_date.slice(0, 4)));
  }
  return [...years].sort((a, b) => b - a);
}

export interface AccountOverview {
  capital: number;
  riskPct: number;
  oneR: number;
  realizedAll: number;
  realizedYtd: number;
  ytdPct: number;
  openCount: number;
  openLongCost: number;
  openShortProceeds: number;
  equityCost: number; // long cost − short proceeds (cost basis)
  /** Market value of open positions; unpriced positions carried at cost. */
  equityMarket: number;
  /** Unrealized P/L over PRICED open positions only. */
  unrealized: number;
  /** Open positions that have a cached market price. */
  pricedOpenCount: number;
  cash: number;
  nav: number; // cost basis: capital + realized
  navMarket: number; // cash + market equity (= nav when nothing is priced)
  cashPct: number | null;
  /** Potential drawdown: total $ lost if every open position hits its stop. */
  pdd: number;
  pddPct: number | null;
  pddNav: number;
  /** Open trades with no initial stop — excluded from PDD, worth flagging. */
  openWithoutStop: number;
  expectancyUsd: number | null;
}

/**
 * Cost-basis account overview (spreadsheet cells B1–G3 equivalent). Without a
 * live price feed, equity is carried at entry cost, so NAV = capital +
 * realized P/L. PDD follows the sheet's definition: NAV loss if every open
 * position stops out at its initial stop.
 */
export function computeAccountOverview(
  trades: Trade[],
  capital: number,
  riskPct: number,
  year: number,
  prices?: Map<string, number>,
): AccountOverview {
  const closed = trades.filter((t) => t.status === "closed" && t.pnl !== null);
  const open = trades.filter((t) => t.status === "open");

  // Partially exited open trades carry their realized portion in pnl.
  const openRealized = open.reduce((acc, t) => acc + (t.pnl ?? 0), 0);
  const realizedAll = closed.reduce((acc, t) => acc + (t.pnl as number), 0) + openRealized;
  const realizedYtd =
    closed
      .filter((t) => t.exit_date?.startsWith(String(year)))
      .reduce((acc, t) => acc + (t.pnl as number), 0) + openRealized;

  // Open positions are valued on the REMAINING shares (scale-outs freed
  // their cost back into cash and realized their P/L into pnl).
  const notional = (t: Trade) => t.entry_price * remainingQty(t) * (t.multiplier ?? 1);
  const openLongCost = open.filter((t) => t.direction === "long").reduce((acc, t) => acc + notional(t), 0);
  const openShortProceeds = open.filter((t) => t.direction === "short").reduce((acc, t) => acc + notional(t), 0);

  const equityCost = openLongCost - openShortProceeds;
  const cash = capital + realizedAll - openLongCost + openShortProceeds;
  const nav = cash + equityCost; // = capital + realizedAll at cost basis

  // Mark-to-market: priced positions at market, the rest carried at cost.
  let equityMarket = 0;
  let unrealized = 0;
  let pricedOpenCount = 0;
  for (const t of open) {
    const dir = t.direction === "long" ? 1 : -1;
    const cost = notional(t);
    // Stocks/ETFs quote under their ticker, options under their OCC contract
    // id — a class-appropriate key, so an option can never be marked with the
    // underlying's share price.
    const key = tradeQuoteKey(t);
    const price = key !== null ? prices?.get(key) : undefined;
    if (price !== undefined && price > 0) {
      const marketValue = price * remainingQty(t) * (t.multiplier ?? 1);
      equityMarket += dir * marketValue;
      unrealized += dir * (marketValue - cost);
      pricedOpenCount += 1;
    } else {
      equityMarket += dir * cost;
    }
  }
  const navMarket = cash + equityMarket;

  const pdd = open.reduce((acc, t) => {
    const frac = t.quantity > 0 ? remainingQty(t) / t.quantity : 0;
    return acc + (t.risk_amount ?? 0) * frac;
  }, 0);
  const openWithoutStop = open.filter((t) => !t.risk_amount).length;

  return {
    capital,
    riskPct,
    // 1R floats with the (market) NAV — as the account grows, so does the
    // risk unit. Equals the cost-basis NAV when nothing is priced.
    oneR: round2c((navMarket * riskPct) / 100),
    realizedAll: round2c(realizedAll),
    realizedYtd: round2c(realizedYtd),
    ytdPct: capital > 0 ? realizedYtd / capital : 0,
    openCount: open.length,
    openLongCost: round2c(openLongCost),
    openShortProceeds: round2c(openShortProceeds),
    equityCost: round2c(equityCost),
    equityMarket: round2c(equityMarket),
    unrealized: round2c(unrealized),
    pricedOpenCount,
    cash: round2c(cash),
    nav: round2c(nav),
    navMarket: round2c(navMarket),
    cashPct: navMarket !== 0 ? cash / navMarket : null,
    pdd: round2c(pdd),
    pddPct: navMarket > 0 ? pdd / navMarket : null,
    pddNav: round2c(navMarket - pdd),
    openWithoutStop,
    expectancyUsd: closed.length ? round2c(realizedAll / closed.length) : null,
  };
}

export interface NavSnapshotLike {
  snapshot_date: string;
  nav: number;
  cash: number;
}

/** Overlay real mark-to-market snapshots onto the cost-basis daily series and
 *  recompute day-over-day NAV change. Snapshot days win; days after the first
 *  snapshot without one (weekends, gaps) carry the last snapshot forward so
 *  the curve doesn't sawtooth back to cost basis; days before the first
 *  snapshot keep the reconstructed cost-basis values. */
export function mergeNavSnapshots(series: DailyNavPoint[], snapshots: NavSnapshotLike[]): DailyNavPoint[] {
  if (snapshots.length === 0) return series;
  const byDate = new Map(snapshots.map((s) => [s.snapshot_date.slice(0, 10), s]));
  const firstSnapDate = snapshots.reduce(
    (min, s) => (s.snapshot_date < min ? s.snapshot_date : min),
    snapshots[0].snapshot_date,
  ).slice(0, 10);
  let prevNav: number | null = null;
  let carried: { nav: number; cash: number } | null = null;
  return series.map((point) => {
    const snap = byDate.get(point.date);
    let nav: number;
    let cash: number;
    if (snap) {
      nav = Math.round(snap.nav * 100) / 100;
      cash = Math.round(snap.cash * 100) / 100;
    } else if (carried && point.date > firstSnapDate) {
      nav = carried.nav;
      cash = carried.cash;
    } else {
      nav = point.nav;
      cash = point.cash;
    }
    const navChangePct = prevNav !== null && prevNav !== 0 ? (nav - prevNav) / prevNav : 0;
    prevNav = nav;
    carried = { nav, cash };
    return { date: point.date, nav, cash, navChangePct };
  });
}

const round2c = (n: number) => Math.round(n * 100) / 100;

export interface PositionSize {
  riskPerShare: number;
  shares: number;
  riskAmount: number;
  cost: number;
  capitalPct: number | null;
}

/** 1R position sizing: shares = floor(1R$ / |entry − stop|). */
export function positionSize(entry: number, stop: number, oneR: number, capital: number | null): PositionSize | null {
  const riskPerShare = Math.abs(entry - stop);
  if (!(entry > 0) || !(stop > 0) || riskPerShare <= 0 || !(oneR > 0)) return null;
  const shares = Math.floor(oneR / riskPerShare);
  const cost = shares * entry;
  return {
    riskPerShare: round2c(riskPerShare),
    shares,
    riskAmount: round2c(shares * riskPerShare),
    cost: round2c(cost),
    capitalPct: capital && capital > 0 ? cost / capital : null,
  };
}

export interface DailyNavPoint {
  date: string;
  nav: number;
  navChangePct: number; // vs previous day
  cash: number;
}

/**
 * Daily cost-basis NAV/cash series reconstructed from trades — the app's
 * stand-in for the spreadsheet's dataNAV sheet until a live price feed lands.
 * NAV(day) = capital + realized P/L to date; cash additionally nets open
 * long cost / short proceeds of positions held that day.
 */
export function dailyNavSeries(trades: Trade[], capital: number, todayIso: string): DailyNavPoint[] {
  const relevant = trades.filter((t) => t.entry_date);
  if (capital <= 0 || relevant.length === 0) return [];

  const realizedByDay = new Map<string, number>();
  const longCostDelta = new Map<string, number>();
  const shortProceedsDelta = new Map<string, number>();
  const add = (map: Map<string, number>, day: string, value: number) =>
    map.set(day, (map.get(day) ?? 0) + value);

  let firstDay = todayIso;
  for (const t of relevant) {
    const entry = t.entry_date.slice(0, 10);
    if (entry < firstDay) firstDay = entry;
    const cost = t.entry_price * t.quantity * (t.multiplier ?? 1);
    if (t.direction === "long") add(longCostDelta, entry, cost);
    else add(shortProceedsDelta, entry, cost);
    if (t.status === "closed" && t.exit_date) {
      const exit = t.exit_date.slice(0, 10);
      if (t.pnl !== null) add(realizedByDay, exit, t.pnl);
      if (t.direction === "long") add(longCostDelta, exit, -cost);
      else add(shortProceedsDelta, exit, -cost);
    }
  }

  const points: DailyNavPoint[] = [];
  let cumRealized = 0;
  let openLongCost = 0;
  let shortProceeds = 0;
  let prevNav = capital;

  // Start one day BEFORE the first trade: a clean capital-only baseline, so
  // even a single trading day draws a visible line.
  let cursor =
    Date.UTC(
      Number(firstDay.slice(0, 4)),
      Number(firstDay.slice(5, 7)) - 1,
      Number(firstDay.slice(8, 10)),
    ) - 86_400_000;
  const end = Date.UTC(
    Number(todayIso.slice(0, 4)),
    Number(todayIso.slice(5, 7)) - 1,
    Number(todayIso.slice(8, 10)),
  );

  // Hard cap of ~5 years of daily points keeps pathological data cheap.
  for (let i = 0; cursor <= end && i < 1830; cursor += 86_400_000, i++) {
    const day = new Date(cursor).toISOString().slice(0, 10);
    cumRealized += realizedByDay.get(day) ?? 0;
    openLongCost += longCostDelta.get(day) ?? 0;
    shortProceeds += shortProceedsDelta.get(day) ?? 0;
    const nav = capital + cumRealized;
    points.push({
      date: day,
      nav: Math.round(nav * 100) / 100,
      navChangePct: prevNav !== 0 ? (nav - prevNav) / prevNav : 0,
      cash: Math.round((capital + cumRealized - openLongCost + shortProceeds) * 100) / 100,
    });
    prevNav = nav;
  }
  return points;
}

export interface EquityPoint {
  date: string;
  cumPnl: number;
}

/** Cumulative realized P/L over time, ordered by exit date. */
export function cumulativePnlSeries(trades: Trade[]): EquityPoint[] {
  const closed = trades
    .filter((t) => t.status === "closed" && t.pnl !== null && t.exit_date)
    .sort((a, b) => (a.exit_date as string).localeCompare(b.exit_date as string));
  let cum = 0;
  return closed.map((t) => {
    cum += t.pnl as number;
    return { date: (t.exit_date as string).slice(0, 10), cumPnl: Math.round(cum * 100) / 100 };
  });
}

/** Compute risk_amount / pnl / status for a manual trade before saving.
 *  multiplier: contract size (options 100, futures point value; 1 otherwise).
 *  A long option without a stop risks exactly its premium — that becomes the
 *  default risk_amount so R-multiples work out of the box. */
export function deriveManualTradeFields(input: {
  direction: "long" | "short";
  entry_price: number;
  quantity: number;
  initial_stop: number | null;
  exit_date: string | null;
  exit_price: number | null;
  commission: number;
  multiplier?: number;
  asset_class?: string;
}): { status: "open" | "closed"; risk_amount: number | null; pnl: number | null } {
  const dir = input.direction === "long" ? 1 : -1;
  const mult = input.multiplier && input.multiplier > 0 ? input.multiplier : 1;
  const risk_amount =
    input.initial_stop !== null && input.initial_stop > 0
      ? Math.round(Math.abs(input.entry_price - input.initial_stop) * input.quantity * mult * 100) / 100
      : input.asset_class === "option" && input.direction === "long"
        ? Math.round(input.entry_price * input.quantity * mult * 100) / 100
        : null;
  const isClosed = input.exit_date !== null && input.exit_price !== null;
  const pnl = isClosed
    ? Math.round(((input.exit_price as number) - input.entry_price) * dir * input.quantity * mult * 100) / 100 -
      input.commission
    : null;
  return {
    status: isClosed ? "closed" : "open",
    risk_amount,
    pnl: pnl === null ? null : Math.round(pnl * 100) / 100,
  };
}
