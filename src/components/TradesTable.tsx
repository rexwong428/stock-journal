import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PnlValue } from "@/components/PnlValue";
import { useLanguage } from "@/contexts/LanguageContext";
import { daysBetween, formatDate, formatNumber, formatR, formatUsd } from "@/lib/format";
import { tradeR } from "@/services/stats";
import type { Trade } from "@/types/db";
import { cn } from "@/lib/utils";

export function TradesTable({
  trades,
  onRowClick,
  emptyText,
}: {
  trades: Trade[];
  onRowClick?: (trade: Trade) => void;
  emptyText: string;
}) {
  const { t } = useLanguage();

  if (trades.length === 0) {
    return <p className="py-10 text-center text-sm text-muted-foreground">{emptyText}</p>;
  }

  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("trade.symbol")}</TableHead>
            <TableHead>{t("trade.status")}</TableHead>
            <TableHead>{t("trade.entryDate")}</TableHead>
            <TableHead className="text-right">{t("trade.entryPrice")}</TableHead>
            <TableHead className="text-right">{t("trade.quantity")}</TableHead>
            <TableHead>{t("trade.exitDate")}</TableHead>
            <TableHead className="text-right">{t("trade.exitPrice")}</TableHead>
            <TableHead className="text-right">{t("trade.pnl")}</TableHead>
            <TableHead className="text-right">{t("trade.pnlR")}</TableHead>
            <TableHead className="text-right">{t("trade.days")}</TableHead>
            <TableHead>{t("trade.strategy")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {trades.map((trade) => {
            const r = tradeR(trade);
            const days = daysBetween(trade.entry_date, trade.exit_date);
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
                      {trade.direction === "long" ? t("trade.long") : t("trade.short")}
                    </Badge>
                  </div>
                </TableCell>
                <TableCell>
                  <Badge variant={trade.status === "open" ? "default" : "secondary"} className="text-[10px]">
                    {trade.status === "open" ? t("trades.open") : t("trades.closed")}
                  </Badge>
                </TableCell>
                <TableCell className="whitespace-nowrap">{formatDate(trade.entry_date)}</TableCell>
                <TableCell className="text-right font-stat">{formatUsd(trade.entry_price)}</TableCell>
                <TableCell className="text-right font-stat">{formatNumber(trade.quantity, 4)}</TableCell>
                <TableCell className="whitespace-nowrap">{formatDate(trade.exit_date)}</TableCell>
                <TableCell className="text-right font-stat">
                  {trade.exit_price === null ? "—" : formatUsd(trade.exit_price)}
                </TableCell>
                <TableCell className="text-right font-stat">
                  <PnlValue value={trade.pnl} />
                </TableCell>
                <TableCell
                  className={cn(
                    "text-right font-stat",
                    r !== null && r > 0 && "text-profit",
                    r !== null && r < 0 && "text-loss",
                  )}
                >
                  {formatR(r)}
                </TableCell>
                <TableCell className="text-right font-stat">{days ?? "—"}</TableCell>
                <TableCell className="max-w-[160px] truncate text-muted-foreground">
                  {trade.strategy ?? "—"}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
