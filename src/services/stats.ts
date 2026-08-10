import type { Trade } from "@/types/db";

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

/** Compute risk_amount / pnl / status for a manual trade before saving. */
export function deriveManualTradeFields(input: {
  direction: "long" | "short";
  entry_price: number;
  quantity: number;
  initial_stop: number | null;
  exit_date: string | null;
  exit_price: number | null;
  commission: number;
}): { status: "open" | "closed"; risk_amount: number | null; pnl: number | null } {
  const dir = input.direction === "long" ? 1 : -1;
  const risk_amount =
    input.initial_stop !== null && input.initial_stop > 0
      ? Math.round(Math.abs(input.entry_price - input.initial_stop) * input.quantity * 100) / 100
      : null;
  const isClosed = input.exit_date !== null && input.exit_price !== null;
  const pnl = isClosed
    ? Math.round(((input.exit_price as number) - input.entry_price) * dir * input.quantity * 100) / 100 -
      input.commission
    : null;
  return {
    status: isClosed ? "closed" : "open",
    risk_amount,
    pnl: pnl === null ? null : Math.round(pnl * 100) / 100,
  };
}
