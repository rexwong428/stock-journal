import { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useLanguage } from "@/contexts/LanguageContext";
import { formatPercent, formatUsd } from "@/lib/format";
import { quarterlyStats, tradeYears } from "@/services/stats";
import type { Trade } from "@/types/db";
import { cn } from "@/lib/utils";

export function QuarterlyPerformance({ trades, currentYear }: { trades: Trade[]; currentYear: number }) {
  const { t } = useLanguage();
  const years = useMemo(() => tradeYears(trades, currentYear), [trades, currentYear]);
  const [year, setYear] = useState(String(currentYear));
  const rows = useMemo(() => quarterlyStats(trades, Number(year)), [trades, year]);

  const signed = (value: number | null, format: (n: number) => string, negate = false) => {
    if (value === null) return "—";
    return format(negate ? -value : value);
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{t("quarter.title")}</CardTitle>
        <Select value={year} onValueChange={setYear}>
          <SelectTrigger className="h-8 w-24">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {years.map((y) => (
              <SelectItem key={y} value={String(y)}>
                {y}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-16" />
                <TableHead className="text-right">{t("quarter.trades")}</TableHead>
                <TableHead className="text-right">{t("quarter.winRate")}</TableHead>
                <TableHead className="text-right">{t("quarter.avgWinR")}</TableHead>
                <TableHead className="text-right">{t("quarter.avgWinUsd")}</TableHead>
                <TableHead className="text-right">{t("quarter.avgLossR")}</TableHead>
                <TableHead className="text-right">{t("quarter.avgLossUsd")}</TableHead>
                <TableHead className="text-right">{t("quarter.pnl")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.label} className={cn(row.label === "YTD" && "border-t-2 font-semibold")}>
                  <TableCell className="font-medium">{row.label}</TableCell>
                  <TableCell className="text-right font-stat">{row.trades}</TableCell>
                  <TableCell className="text-right font-stat">
                    {row.winRate === null ? "—" : formatPercent(row.winRate)}
                  </TableCell>
                  <TableCell className="text-right font-stat text-profit">
                    {row.avgWinR === null ? "—" : `+${row.avgWinR.toFixed(2)}`}
                  </TableCell>
                  <TableCell className="text-right font-stat text-profit">
                    {signed(row.avgWinAmount, formatUsd)}
                  </TableCell>
                  <TableCell className="text-right font-stat text-loss">
                    {row.avgLossR === null ? "—" : `-${row.avgLossR.toFixed(2)}`}
                  </TableCell>
                  <TableCell className="text-right font-stat text-loss">
                    {signed(row.avgLossAmount, formatUsd, true)}
                  </TableCell>
                  <TableCell
                    className={cn(
                      "text-right font-stat",
                      row.pnl > 0 && "text-profit",
                      row.pnl < 0 && "text-loss",
                    )}
                  >
                    {formatUsd(row.pnl)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}
