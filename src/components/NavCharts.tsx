import { useMemo } from "react";
import { Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useLanguage } from "@/contexts/LanguageContext";
import { formatUsd } from "@/lib/format";
import { dailyNavSeries, mergeNavSnapshots, type NavSnapshotLike } from "@/services/stats";
import type { Trade } from "@/types/db";

const axisTick = { fontSize: 11, fill: "hsl(var(--muted-foreground))" };
const tooltipStyle = {
  backgroundColor: "hsl(var(--popover))",
  border: "1px solid hsl(var(--border))",
  borderRadius: "var(--radius)",
  color: "hsl(var(--popover-foreground))",
  fontSize: 12,
};

/** NAV Change % + Cash charts: cost-basis reconstruction, overlaid with real
 *  mark-to-market snapshots on the days the daily price job has run. */
export function NavCharts({
  trades,
  capital,
  snapshots = [],
}: {
  trades: Trade[];
  capital: number | null;
  snapshots?: NavSnapshotLike[];
}) {
  const { t } = useLanguage();
  const series = useMemo(() => {
    if (!capital || capital <= 0) return [];
    const base = dailyNavSeries(trades, capital, new Date().toISOString().slice(0, 10));
    return mergeNavSnapshots(base, snapshots);
  }, [trades, capital, snapshots]);

  const empty = series.length === 0;
  const emptyState = (
    <div className="flex h-full items-center justify-center rounded-md border border-dashed border-border text-sm text-muted-foreground">
      {t("charts.noData")}
    </div>
  );

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">{t("charts.navChange")}</CardTitle>
        </CardHeader>
        <CardContent className="h-56">
          {empty ? (
            emptyState
          ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={series} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="date" tick={axisTick} tickLine={false} axisLine={false} minTickGap={40} />
              <YAxis
                tick={axisTick}
                tickLine={false}
                axisLine={false}
                width={56}
                domain={["auto", "auto"]}
                tickFormatter={(v: number) => `${(v * 100).toFixed(2)}%`}
              />
              <Tooltip
                cursor={{ stroke: "hsl(var(--border))" }}
                formatter={(value) => [`${(Number(value) * 100).toFixed(2)}%`, t("charts.navChange")]}
                contentStyle={tooltipStyle}
              />
              <Line type="linear" dataKey="navChangePct" stroke="hsl(var(--primary))" strokeWidth={1.5} dot={false} />
            </LineChart>
          </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">{t("charts.cash")}</CardTitle>
        </CardHeader>
        <CardContent className="h-56">
          {empty ? (
            emptyState
          ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={series} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id="cashFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="hsl(var(--warning))" stopOpacity={0.3} />
                  <stop offset="100%" stopColor="hsl(var(--warning))" stopOpacity={0.05} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="date" tick={axisTick} tickLine={false} axisLine={false} minTickGap={40} />
              <YAxis
                tick={axisTick}
                tickLine={false}
                axisLine={false}
                width={64}
                tickFormatter={(v: number) => formatUsd(v, { whole: true })}
              />
              <Tooltip
                cursor={{ stroke: "hsl(var(--border))" }}
                formatter={(value, _name, item) => {
                  const nav = (item?.payload as { nav?: number } | undefined)?.nav;
                  const pct = nav ? ` (${((Number(value) / nav) * 100).toFixed(1)}%)` : "";
                  return [`${formatUsd(Number(value))}${pct}`, t("charts.cash")];
                }}
                contentStyle={tooltipStyle}
              />
              <Area
                type="step"
                dataKey="cash"
                stroke="hsl(var(--warning))"
                strokeWidth={1.5}
                fill="url(#cashFill)"
              />
            </AreaChart>
          </ResponsiveContainer>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
