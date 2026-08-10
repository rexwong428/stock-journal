import { useMemo } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useLanguage } from "@/contexts/LanguageContext";
import { formatUsd } from "@/lib/format";
import { cumulativePnlSeries } from "@/services/stats";
import type { Trade } from "@/types/db";

export function EquityCurveChart({ trades }: { trades: Trade[] }) {
  const { t } = useLanguage();
  const series = useMemo(() => cumulativePnlSeries(trades), [trades]);

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{t("dash.cumulativePnl")}</CardTitle>
      </CardHeader>
      <CardContent className="h-64">
        {series.length === 0 ? (
          <div className="flex h-full items-center justify-center rounded-md border border-dashed border-border text-sm text-muted-foreground">
            {t("charts.noData")}
          </div>
        ) : (
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={series} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id="pnlFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.25} />
                <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
            <XAxis
              dataKey="date"
              tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
              tickLine={false}
              axisLine={false}
              minTickGap={40}
            />
            <YAxis
              tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
              tickLine={false}
              axisLine={false}
              width={64}
              tickFormatter={(v: number) => formatUsd(v, { whole: true })}
            />
            <Tooltip
              cursor={{ stroke: "hsl(var(--border))" }}
              formatter={(value) => [formatUsd(Number(value)), t("dash.cumulativePnl")]}
              contentStyle={{
                backgroundColor: "hsl(var(--popover))",
                border: "1px solid hsl(var(--border))",
                borderRadius: "var(--radius)",
                color: "hsl(var(--popover-foreground))",
                fontSize: 12,
              }}
            />
            <Area type="monotone" dataKey="cumPnl" stroke="hsl(var(--primary))" strokeWidth={2} fill="url(#pnlFill)" />
          </AreaChart>
        </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  );
}
