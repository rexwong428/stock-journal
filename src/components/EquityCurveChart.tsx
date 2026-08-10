import { useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLanguage } from "@/contexts/LanguageContext";
import { formatUsd } from "@/lib/format";
import {
  cumulativePnlSeries,
  dailyNavSeries,
  mergeNavSnapshots,
  type NavSnapshotLike,
} from "@/services/stats";
import type { Trade } from "@/types/db";

type Mode = "portfolio" | "realized";

/**
 * P/L curve with two views: mark-to-market portfolio performance (default —
 * moves with daily prices via the NAV series) and realized-only (books P/L on
 * exit days).
 */
export function EquityCurveChart({
  trades,
  capital,
  snapshots = [],
}: {
  trades: Trade[];
  capital?: number | null;
  snapshots?: NavSnapshotLike[];
}) {
  const { t } = useLanguage();
  const [mode, setMode] = useState<Mode>("portfolio");

  const realized = useMemo(
    () => cumulativePnlSeries(trades).map((p) => ({ date: p.date, value: p.cumPnl })),
    [trades],
  );

  const portfolio = useMemo(() => {
    if (!capital || capital <= 0) return [];
    const base = dailyNavSeries(trades, capital, new Date().toISOString().slice(0, 10));
    return mergeNavSnapshots(base, snapshots).map((p) => ({
      date: p.date,
      value: Math.round((p.nav - capital) * 100) / 100,
    }));
  }, [trades, capital, snapshots]);

  const series = mode === "portfolio" ? portfolio : realized;
  const label = mode === "portfolio" ? t("charts.portfolioPnl") : t("dash.cumulativePnl");

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
        <Tabs value={mode} onValueChange={(v) => setMode(v as Mode)}>
          <TabsList className="h-8">
            <TabsTrigger value="portfolio" className="px-2.5 py-1 text-xs">
              {t("charts.portfolio")}
            </TabsTrigger>
            <TabsTrigger value="realized" className="px-2.5 py-1 text-xs">
              {t("charts.realized")}
            </TabsTrigger>
          </TabsList>
        </Tabs>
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
                domain={["auto", "auto"]}
                tickFormatter={(v: number) => formatUsd(v, { whole: true })}
              />
              <Tooltip
                cursor={{ stroke: "hsl(var(--border))" }}
                formatter={(value) => [formatUsd(Number(value)), label]}
                contentStyle={{
                  backgroundColor: "hsl(var(--popover))",
                  border: "1px solid hsl(var(--border))",
                  borderRadius: "var(--radius)",
                  color: "hsl(var(--popover-foreground))",
                  fontSize: 12,
                }}
              />
              <Area
                type={mode === "portfolio" ? "linear" : "monotone"}
                dataKey="value"
                stroke="hsl(var(--primary))"
                strokeWidth={2}
                fill="url(#pnlFill)"
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  );
}
