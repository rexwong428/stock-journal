import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { StatCard } from "@/components/StatCard";
import { TradesTable } from "@/components/TradesTable";
import { TradeFormDialog } from "@/components/TradeFormDialog";
import { AccountOverview } from "@/components/AccountOverview";
import { PositionSizeCalculator } from "@/components/PositionSizeCalculator";
import { QuarterlyPerformance } from "@/components/QuarterlyPerformance";
import { useLanguage } from "@/contexts/LanguageContext";
import { formatNumber, formatPercent, formatUsd } from "@/lib/format";
import { computeStats, cumulativePnlSeries } from "@/services/stats";
import { useTrades } from "@/hooks/useTrades";
import { useProfile } from "@/hooks/useProfile";
import type { Trade } from "@/types/db";

export default function Dashboard() {
  const { t } = useLanguage();
  const { data: trades = [], isLoading } = useTrades();
  const { data: profile } = useProfile();
  const [editing, setEditing] = useState<Trade | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const stats = useMemo(() => computeStats(trades), [trades]);
  const series = useMemo(() => cumulativePnlSeries(trades), [trades]);
  const recent = trades.slice(0, 5);
  const currentYear = new Date().getFullYear();
  const capital = profile?.capital ?? null;
  const riskPct = profile?.risk_pct ?? 3;
  const oneR = capital ? Math.round(capital * riskPct) / 100 : null;

  if (isLoading) {
    return (
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">{t("dash.title")}</h1>
        <Button
          size="sm"
          onClick={() => {
            setEditing(null);
            setFormOpen(true);
          }}
        >
          {t("trades.add")}
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <AccountOverview trades={trades} capital={capital} riskPct={riskPct} year={currentYear} />
        </div>
        <PositionSizeCalculator oneR={oneR} capital={capital} />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={t("dash.trades")} value={String(stats.closedCount)} />
        <StatCard label={t("dash.winRate")} value={formatPercent(stats.winRate)} />
        <StatCard
          label={t("dash.totalPnl")}
          value={formatUsd(stats.totalPnl)}
          tone={stats.totalPnl > 0 ? "profit" : stats.totalPnl < 0 ? "loss" : "neutral"}
        />
        <StatCard label={t("dash.openTrades")} value={String(stats.openCount)} />
        <StatCard
          label={t("dash.avgWinR")}
          value={stats.avgWinR === null ? "—" : `+${stats.avgWinR.toFixed(2)}R`}
          tone={stats.avgWinR !== null ? "profit" : "neutral"}
        />
        <StatCard
          label={t("dash.avgLossR")}
          value={stats.avgLossR === null ? "—" : `-${stats.avgLossR.toFixed(2)}R`}
          tone={stats.avgLossR !== null ? "loss" : "neutral"}
        />
        <StatCard
          label={t("dash.expectancy")}
          value={stats.expectancyR === null ? "—" : `${stats.expectancyR >= 0 ? "+" : ""}${stats.expectancyR.toFixed(2)}R`}
          tone={
            stats.expectancyR === null ? "neutral" : stats.expectancyR >= 0 ? "profit" : "loss"
          }
        />
        <StatCard label={t("dash.profitFactor")} value={formatNumber(stats.profitFactor)} />
      </div>

      {series.length >= 2 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">{t("dash.cumulativePnl")}</CardTitle>
          </CardHeader>
          <CardContent className="h-64">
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
                <Area
                  type="monotone"
                  dataKey="cumPnl"
                  stroke="hsl(var(--primary))"
                  strokeWidth={2}
                  fill="url(#pnlFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      <QuarterlyPerformance trades={trades} currentYear={currentYear} />

      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">{t("dash.recentTrades")}</CardTitle>
          <Button variant="ghost" size="sm" asChild>
            <Link to="/trades">{t("dash.viewAll")}</Link>
          </Button>
        </CardHeader>
        <CardContent>
          <TradesTable
            trades={recent}
            emptyText={t("dash.noTrades")}
            onRowClick={(trade) => {
              setEditing(trade);
              setFormOpen(true);
            }}
          />
        </CardContent>
      </Card>

      <TradeFormDialog open={formOpen} onOpenChange={setFormOpen} trade={editing} />
    </div>
  );
}
