import type { Trade } from "@/types/db";
import { computeStats } from "@/services/stats";

export interface StrategyStats {
  tradeCount: number;
  closedCount: number;
  wins: number;
  losses: number;
  winRate: number | null;
  profitFactor: number | null;
  avgWinLoss: number | null; // avg win $ ÷ avg loss $
  maxDrawdown: number; // ≤ 0, from the strategy's cumulative realized P/L
  recoveryFactor: number | null; // total P/L ÷ |max drawdown|
  consistency: number | null; // 0–100, 1 − biggest-win concentration
  totalPnl: number;
}

/** Max peak-to-trough fall of cumulative realized P/L (closed trades by exit date). */
export function maxDrawdown(trades: Trade[]): number {
  const closed = trades
    .filter((t) => t.status === "closed" && t.pnl !== null && t.exit_date)
    .sort((a, b) => (a.exit_date as string).localeCompare(b.exit_date as string));
  let cum = 0;
  let peak = 0;
  let dd = 0;
  for (const t of closed) {
    cum += t.pnl as number;
    if (cum > peak) peak = cum;
    dd = Math.min(dd, cum - peak);
  }
  return Math.round(dd * 100) / 100;
}

/** Simplified Zella-style consistency: how spread out the profits are.
 *  100 = evenly earned; low = one outlier trade carries the results. */
export function consistencyScore(trades: Trade[]): number | null {
  const winPnls = trades
    .filter((t) => t.status === "closed" && t.pnl !== null && (t.pnl as number) > 0)
    .map((t) => t.pnl as number);
  if (winPnls.length === 0) return null;
  const gross = winPnls.reduce((a, b) => a + b, 0);
  if (gross <= 0) return null;
  const concentration = Math.max(...winPnls) / gross;
  return Math.round((1 - concentration) * 100);
}

export function computeStrategyStats(trades: Trade[]): StrategyStats {
  const s = computeStats(trades);
  const dd = maxDrawdown(trades);
  const avgWinLoss =
    s.avgWinAmount !== null && s.avgLossAmount !== null && s.avgLossAmount > 0
      ? s.avgWinAmount / s.avgLossAmount
      : null;
  return {
    tradeCount: trades.length,
    closedCount: s.closedCount,
    wins: s.winCount,
    losses: s.lossCount,
    winRate: s.winRate,
    profitFactor: s.profitFactor,
    avgWinLoss,
    maxDrawdown: dd,
    recoveryFactor: dd < 0 ? s.totalPnl / Math.abs(dd) : null,
    consistency: consistencyScore(trades),
    totalPnl: s.totalPnl,
  };
}

export interface RadarPoint {
  axis: string;
  value: number; // 0–100
}

const capScale = (value: number | null, cap: number): number =>
  value === null ? 0 : Math.round(Math.min(Math.max(value, 0), cap) / cap * 100);

/** Six-axis radar, EliteJournal-style: ratios capped at 3×, drawdown inverted. */
export function radarPoints(
  stats: StrategyStats,
  labels: { winRate: string; profitFactor: string; avgWinLoss: string; recovery: string; drawdown: string; consistency: string },
): RadarPoint[] {
  const grossReference = stats.totalPnl + Math.abs(stats.maxDrawdown);
  const drawdownScore =
    stats.closedCount === 0
      ? 0
      : stats.maxDrawdown === 0
        ? 100
        : grossReference > 0
          ? Math.round(Math.max(0, 1 - Math.abs(stats.maxDrawdown) / grossReference) * 100)
          : 0;
  return [
    { axis: labels.winRate, value: stats.winRate === null ? 0 : Math.round(stats.winRate * 100) },
    { axis: labels.profitFactor, value: capScale(stats.profitFactor, 3) },
    { axis: labels.avgWinLoss, value: capScale(stats.avgWinLoss, 3) },
    { axis: labels.recovery, value: capScale(stats.recoveryFactor, 3) },
    { axis: labels.drawdown, value: drawdownScore },
    { axis: labels.consistency, value: stats.consistency ?? 0 },
  ];
}
