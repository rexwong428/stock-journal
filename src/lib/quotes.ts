// Quote-key resolution: which symbol_prices row (if any) may mark a trade.
// Stocks/ETFs quote under their ticker; options under their OCC contract id
// (e.g. NVDA260522C00250000) so they can never be confused with the
// underlying's share price. A copy of occOptionId lives in
// supabase/functions/refresh-prices/index.ts — keep the formats identical.

import type { Trade } from "@/types/db";

export function occOptionId(
  underlying: string,
  expiry: string, // YYYY-MM-DD
  strike: number,
  right: "C" | "P",
): string {
  const yymmdd = expiry.slice(2, 4) + expiry.slice(5, 7) + expiry.slice(8, 10);
  const strikeStr = String(Math.round(strike * 1000)).padStart(8, "0");
  return `${underlying.toUpperCase()}${yymmdd}${right}${strikeStr}`;
}

/** The symbol_prices key that may price this trade, or null (carried at cost). */
export function tradeQuoteKey(
  trade: Pick<Trade, "symbol" | "asset_class" | "option_expiry" | "option_strike" | "option_right">,
): string | null {
  if (trade.asset_class === "stock" || trade.asset_class === "etf") return trade.symbol;
  if (
    trade.asset_class === "option" &&
    trade.option_expiry &&
    trade.option_strike &&
    trade.option_right
  ) {
    return occOptionId(trade.symbol, trade.option_expiry.slice(0, 10), trade.option_strike, trade.option_right);
  }
  return null;
}
