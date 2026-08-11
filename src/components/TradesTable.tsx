import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PnlValue } from "@/components/PnlValue";
import { useLanguage } from "@/contexts/LanguageContext";
import { daysBetween, formatDate, formatNumber, formatPercent, formatR, formatUsd } from "@/lib/format";
import { sectorLabel } from "@/lib/sectors";
import { useSymbolPrices } from "@/hooks/usePrices";
import { tradeR } from "@/services/stats";
import { tradeQuoteKey } from "@/lib/quotes";
import type { Trade } from "@/types/db";
import { cn } from "@/lib/utils";

export function TradesTable({
  trades,
  onRowClick,
  emptyText,
  variant = "compact",
}: {
  trades: Trade[];
  onRowClick?: (trade: Trade) => void;
  emptyText: string;
  /** "full" mirrors every column of the original spreadsheet log. */
  variant?: "compact" | "full";
}) {
  const { t, langPick } = useLanguage();
  const { data: prices } = useSymbolPrices();
  const full = variant === "full";

  if (trades.length === 0) {
    return <p className="py-10 text-center text-sm text-muted-foreground">{emptyText}</p>;
  }

  const num = (value: number | null | undefined, format: (n: number) => string) =>
    value === null || value === undefined ? "—" : format(value);

  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("trade.symbol")}</TableHead>
            {full && <TableHead>{t("trade.assetClass")}</TableHead>}
            {full && <TableHead>{t("trade.strategy")}</TableHead>}
            <TableHead>{t("trade.status")}</TableHead>
            <TableHead>{t("trade.entryDate")}</TableHead>
            <TableHead className="text-right">{t("trade.entryPrice")}</TableHead>
            <TableHead className="text-right">{t("trade.quantity")}</TableHead>
            {full && (
              <>
                <TableHead className="text-right">{t("trade.initialStop")}</TableHead>
                <TableHead className="text-right">{t("trade.initialTarget")}</TableHead>
                <TableHead className="text-right">{t("trade.trailingStop")}</TableHead>
              </>
            )}
            <TableHead>{t("trade.exitDate")}</TableHead>
            <TableHead className="text-right">{t("trade.exitPrice")}</TableHead>
            {full && (
              <>
                <TableHead className="text-right">{t("trade.commission")}</TableHead>
                <TableHead className="text-right">{t("trade.riskAmount")}</TableHead>
                <TableHead className="text-right">{t("trade.riskPct")}</TableHead>
              </>
            )}
            <TableHead className="text-right">{t("trade.pnl")}</TableHead>
            {full && <TableHead className="text-right">{t("trade.pnlPct")}</TableHead>}
            <TableHead className="text-right">{t("trade.pnlR")}</TableHead>
            {full && <TableHead className="text-right">{t("trade.marketPrice")}</TableHead>}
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
            // Open + priced positions show mark-to-market P/L (like the
            // spreadsheet's Market Price column); closed trades show realized.
            const dir = trade.direction === "long" ? 1 : -1;
            const displayPnl =
              trade.pnl !== null
                ? trade.pnl
                : marketPrice !== null
                  ? Math.round((marketPrice - trade.entry_price) * dir * trade.quantity * mult * 100) / 100
                  : null;
            const r = tradeR({ pnl: displayPnl, risk_amount: trade.risk_amount });
            const days = daysBetween(
              trade.entry_date,
              trade.exit_date ?? (isOpen ? new Date().toISOString().slice(0, 10) : null),
            );
            const riskPct = trade.risk_amount !== null && entryCost > 0 ? trade.risk_amount / entryCost : null;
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
                        "px-1.5 text-[10px]",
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
                  <Badge variant={trade.status === "open" ? "default" : "secondary"} className="text-[10px]">
                    {trade.status === "open" ? t("trades.open") : t("trades.closed")}
                  </Badge>
                </TableCell>
                <TableCell className="whitespace-nowrap">{formatDate(trade.entry_date)}</TableCell>
                <TableCell className="text-right font-stat">{formatUsd(trade.entry_price)}</TableCell>
                <TableCell className="text-right font-stat">{formatNumber(trade.quantity, 4)}</TableCell>
                {full && (
                  <>
                    <TableCell className="text-right font-stat">{num(trade.initial_stop, formatUsd)}</TableCell>
                    <TableCell className="text-right font-stat">{num(trade.initial_target, formatUsd)}</TableCell>
                    <TableCell className="text-right font-stat">{num(trade.trailing_stop, formatUsd)}</TableCell>
                  </>
                )}
                <TableCell className="whitespace-nowrap">{formatDate(trade.exit_date)}</TableCell>
                <TableCell className="text-right font-stat">{num(trade.exit_price, formatUsd)}</TableCell>
                {full && (
                  <>
                    <TableCell className="text-right font-stat">{formatUsd(trade.commission)}</TableCell>
                    <TableCell className="text-right font-stat">{num(trade.risk_amount, formatUsd)}</TableCell>
                    <TableCell className="text-right font-stat">{riskPct === null ? "—" : formatPercent(riskPct)}</TableCell>
                  </>
                )}
                <TableCell className="text-right font-stat">
                  <PnlValue value={displayPnl} />
                </TableCell>
                {full && (
                  <TableCell
                    className={cn(
                      "text-right font-stat",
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
                    r !== null && r > 0 && "text-profit",
                    r !== null && r < 0 && "text-loss",
                  )}
                >
                  {formatR(r)}
                </TableCell>
                {full && (
                  <TableCell className="text-right font-stat">
                    {marketPrice === null ? <span className="text-muted-foreground">—</span> : formatUsd(marketPrice)}
                  </TableCell>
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
