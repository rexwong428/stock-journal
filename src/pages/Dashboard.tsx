import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { StatCard } from "@/components/StatCard";
import { TradesTable } from "@/components/TradesTable";
import { TradeFormDialog } from "@/components/TradeFormDialog";
import { AccountOverview } from "@/components/AccountOverview";
import { EquityCurveChart } from "@/components/EquityCurveChart";
import { NavCharts } from "@/components/NavCharts";
import { QuarterlyPerformance } from "@/components/QuarterlyPerformance";
import { useLanguage } from "@/contexts/LanguageContext";
import { formatNumber, formatPercent, formatUsd } from "@/lib/format";
import { computeStats } from "@/services/stats";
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
  const recent = trades.slice(0, 5);
  const currentYear = new Date().getFullYear();
  const capital = profile?.capital ?? null;
  const riskPct = profile?.risk_pct ?? 3;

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

      <AccountOverview trades={trades} capital={capital} riskPct={riskPct} year={currentYear} />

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

      <EquityCurveChart trades={trades} />
      <NavCharts trades={trades} capital={capital} />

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
