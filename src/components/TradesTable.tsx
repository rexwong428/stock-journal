import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PnlValue } from "@/components/PnlValue";
import { useLanguage } from "@/contexts/LanguageContext";
import { daysBetween, formatDate, formatNumber, formatPercent, formatR, formatUsd } from "@/lib/format";
import { sectorLabel } from "@/lib/sectors";
import { useSymbolPrices } from "@/hooks/usePrices";
import { remainingQty, tradeR } from "@/services/stats";
import { tradeQuoteKey } from "@/lib/quotes";
import type { Trade } from "@/types/db";
import { cn } from "@/lib/utils";

// Column groups (full variant), ordered 基本 → 表現 → 風險 → 進場 → 離場 —
// each group shares a subtle theme-token tint like the original spreadsheet.
const TINT = {
  entry: "bg-primary/[0.05]",
  exit: "bg-warning/[0.07]",
  risk: "bg-loss/[0.05]",
  perf: "bg-profit/[0.06]",
} as const;

export function TradesTable({
  trades,
  onRowClick,
  emptyText,
  variant = "compact",
  nav = null,
}: {
  trades: Trade[];
  onRowClick?: (trade: Trade) => void;
  emptyText: string;
  /** "full" mirrors every column of the original spreadsheet log. */
  variant?: "compact" | "full";
  /** Portfolio NAV — 風險 % is each trade's risk as a share of this. */
  nav?: number | null;
}) {
  const { t, langPick } = useLanguage();
  const { data: prices } = useSymbolPrices();
  const full = variant === "full";
  // Tints only in the full (grouped) table; the compact dashboard stays flat.
  const g = (key: keyof typeof TINT) => (full ? TINT[key] : undefined);

  // Sparse columns appear only when some visible row actually uses them.
  const showTarget = trades.some((t) => t.initial_target !== null);
  const showTrailing = trades.some((t) => t.trailing_stop !== null);
  const entrySpan = 4 + (showTarget ? 1 : 0) + (showTrailing ? 1 : 0);
  // An all-open view (持倉中 tab) has nothing to say in the 離場 group.
  const showExit = !full || trades.some((t) => t.status === "closed");

  if (trades.length === 0) {
    return <p className="py-10 text-center text-sm text-muted-foreground">{emptyText}</p>;
  }

  const num = (value: number | null | undefined, format: (n: number) => string) =>
    value === null || value === undefined ? "—" : format(value);

  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          {full && (
            <TableRow className="border-b-0 hover:bg-transparent">
              <TableHead colSpan={4} className="h-7 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {t("table.groupBasic")}
              </TableHead>
              <TableHead colSpan={4} className={cn("h-7 text-[11px] font-semibold uppercase tracking-wider text-profit", TINT.perf)}>
                {t("table.groupPerf")}
              </TableHead>
              <TableHead colSpan={2} className={cn("h-7 text-[11px] font-semibold uppercase tracking-wider text-loss", TINT.risk)}>
                {t("table.groupRisk")}
              </TableHead>
              <TableHead colSpan={entrySpan} className={cn("h-7 text-[11px] font-semibold uppercase tracking-wider text-primary", TINT.entry)}>
                {t("trade.entrySection")}
              </TableHead>
              {showExit && (
                <TableHead colSpan={3} className={cn("h-7 text-[11px] font-semibold uppercase tracking-wider text-warning", TINT.exit)}>
                  {t("trade.exitSection")}
                </TableHead>
              )}
              <TableHead colSpan={2} className="h-7" />
            </TableRow>
          )}
          <TableRow>
            <TableHead>{t("trade.symbol")}</TableHead>
            {full && <TableHead>{t("trade.assetClass")}</TableHead>}
            {full && <TableHead>{t("trade.strategy")}</TableHead>}
            <TableHead>{t("trade.status")}</TableHead>
            <TableHead className={cn("text-right", g("perf"))}>{t("trade.pnl")}</TableHead>
            {full && <TableHead className={cn("text-right", TINT.perf)}>{t("trade.pnlPct")}</TableHead>}
            <TableHead className={cn("text-right", g("perf"))}>{t("trade.pnlR")}</TableHead>
            {full && <TableHead className={cn("text-right", TINT.perf)}>{t("trade.marketPrice")}</TableHead>}
            {full && (
              <>
                <TableHead className={cn("text-right", TINT.risk)}>{t("trade.riskAmount")}</TableHead>
                <TableHead className={cn("text-right", TINT.risk)}>{t("trade.riskPct")}</TableHead>
              </>
            )}
            <TableHead className={g("entry")}>{t("trade.entryDate")}</TableHead>
            <TableHead className={cn("text-right", g("entry"))}>{t("trade.entryPrice")}</TableHead>
            <TableHead className={cn("text-right", g("entry"))}>{t("trade.quantity")}</TableHead>
            {full && (
              <>
                <TableHead className={cn("text-right", TINT.entry)}>{t("trade.initialStop")}</TableHead>
                {showTarget && <TableHead className={cn("text-right", TINT.entry)}>{t("trade.initialTarget")}</TableHead>}
                {showTrailing && <TableHead className={cn("text-right", TINT.entry)}>{t("trade.trailingStop")}</TableHead>}
              </>
            )}
            {showExit && <TableHead className={g("exit")}>{t("trade.exitDate")}</TableHead>}
            {showExit && <TableHead className={cn("text-right", g("exit"))}>{t("trade.exitPrice")}</TableHead>}
            {full && showExit && <TableHead className={cn("text-right", TINT.exit)}>{t("trade.commission")}</TableHead>}
            <TableHead className="text-right">{t("trade.days")}</TableHead>
            {full ? <TableHead>{t("trade.sector")}</TableHead> : <TableHead>{t("trade.strategy")}</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {trades.map((trade) => {
            const isOpen = trade.status === "open";
            const quoteKey = tradeQuoteKey(trade);
            const marketPrice = isOpen && quoteKey !== null ? prices?.get(quoteKey) ?? null : null;
            const mult = trade.multiplier ?? 1;
            const entryCost = trade.entry_price * trade.quantity * mult;
            // Closed: realized. Open: realized-so-far (scale-outs) plus
            // mark-to-market on the REMAINING shares when a quote exists.
            const dir = trade.direction === "long" ? 1 : -1;
            const remaining = remainingQty(trade);
            const unrealized =
              isOpen && marketPrice !== null
                ? Math.round((marketPrice - trade.entry_price) * dir * remaining * mult * 100) / 100
                : null;
            const displayPnl = !isOpen
              ? trade.pnl
              : trade.pnl !== null || unrealized !== null
                ? Math.round(((trade.pnl ?? 0) + (unrealized ?? 0)) * 100) / 100
                : null;
            const r = tradeR({ pnl: displayPnl, risk_amount: trade.risk_amount });
            const days = daysBetween(
              trade.entry_date,
              trade.exit_date ?? (isOpen ? new Date().toISOString().slice(0, 10) : null),
            );
            // Risk as a share of the whole portfolio: what a full stop-out of
            // this position would cost the account.
            const riskPct =
              trade.risk_amount !== null && nav !== null && nav > 0 ? trade.risk_amount / nav : null;
            const pnlPct = displayPnl !== null && entryCost > 0 ? displayPnl / entryCost : null;
            return (
              <TableRow
                key={trade.id}
                className={cn(onRowClick && "cursor-pointer")}
                onClick={() => onRowClick?.(trade)}
              >
                <TableCell>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{trade.symbol}</span>
                    <Badge
                      variant="outline"
                      className={cn(
                        "px-1.5 text-[11px]",
                        trade.direction === "long"
                          ? "border-profit/40 text-profit"
                          : "border-loss/40 text-loss",
                      )}
                    >
                      {trade.direction === "long" ? t("trade.longBadge") : t("trade.shortBadge")}
                    </Badge>
                  </div>
                </TableCell>
                {full && (
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {t(`assetClass.${trade.asset_class ?? "stock"}` as const)}
                  </TableCell>
                )}
                {full && (
                  <TableCell className="max-w-[140px] truncate text-muted-foreground">
                    {trade.strategy ?? "—"}
                  </TableCell>
                )}
                <TableCell>
                  <Badge variant={trade.status === "open" ? "default" : "secondary"} className="text-[11px]">
                    {trade.status === "open" ? t("trades.open") : t("trades.closed")}
                  </Badge>
                </TableCell>
                <TableCell className={cn("text-right font-stat", g("perf"))}>
                  <PnlValue value={displayPnl} />
                </TableCell>
                {full && (
                  <TableCell
                    className={cn(
                      "text-right font-stat",
                      TINT.perf,
                      pnlPct !== null && pnlPct > 0 && "text-profit",
                      pnlPct !== null && pnlPct < 0 && "text-loss",
                    )}
                  >
                    {pnlPct === null ? "—" : formatPercent(pnlPct)}
                  </TableCell>
                )}
                <TableCell
                  className={cn(
                    "text-right font-stat",
                    g("perf"),
                    r !== null && r > 0 && "text-profit",
                    r !== null && r < 0 && "text-loss",
                  )}
                >
                  {formatR(r)}
                </TableCell>
                {full && (
                  <TableCell className={cn("text-right font-stat", TINT.perf)}>
                    {marketPrice === null ? <span className="text-muted-foreground">—</span> : formatUsd(marketPrice)}
                  </TableCell>
                )}
                {full && (
                  <>
                    <TableCell className={cn("text-right font-stat", TINT.risk)}>{num(trade.risk_amount, formatUsd)}</TableCell>
                    <TableCell className={cn("text-right font-stat", TINT.risk)}>
                      {riskPct === null ? "—" : formatPercent(riskPct)}
                    </TableCell>
                  </>
                )}
                <TableCell className={cn("whitespace-nowrap", g("entry"))}>{formatDate(trade.entry_date)}</TableCell>
                <TableCell className={cn("text-right font-stat", g("entry"))}>{formatUsd(trade.entry_price)}</TableCell>
                <TableCell className={cn("text-right font-stat whitespace-nowrap", g("entry"))}>
                  {formatNumber(trade.quantity, 4)}
                  {isOpen && remaining < trade.quantity && (
                    <span className="ml-1 text-[11px] text-muted-foreground">
                      ({t("trade.remaining")} {formatNumber(remaining, 4)})
                    </span>
                  )}
                </TableCell>
                {full && (
                  <>
                    <TableCell className={cn("text-right font-stat", TINT.entry)}>{num(trade.initial_stop, formatUsd)}</TableCell>
                    {showTarget && (
                      <TableCell className={cn("text-right font-stat", TINT.entry)}>{num(trade.initial_target, formatUsd)}</TableCell>
                    )}
                    {showTrailing && (
                      <TableCell className={cn("text-right font-stat", TINT.entry)}>{num(trade.trailing_stop, formatUsd)}</TableCell>
                    )}
                  </>
                )}
                {showExit && (
                  <TableCell className={cn("whitespace-nowrap", g("exit"))}>{formatDate(trade.exit_date)}</TableCell>
                )}
                {showExit && (
                  <TableCell className={cn("text-right font-stat", g("exit"))}>{num(trade.exit_price, formatUsd)}</TableCell>
                )}
                {full && showExit && (
                  <TableCell className={cn("text-right font-stat", TINT.exit)}>{formatUsd(trade.commission)}</TableCell>
                )}
                <TableCell className="text-right font-stat">{days ?? "—"}</TableCell>
                {full ? (
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {trade.sector ? sectorLabel(trade.sector, langPick) : "—"}
                  </TableCell>
                ) : (
                  <TableCell className="max-w-[160px] truncate text-muted-foreground">
                    {trade.strategy ?? "—"}
                  </TableCell>
                )}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
