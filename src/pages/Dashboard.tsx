import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { TradesTable } from "@/components/TradesTable";
import { TradeFormDialog } from "@/components/TradeFormDialog";
import { AccountOverview } from "@/components/AccountOverview";
import { EquityCurveChart } from "@/components/EquityCurveChart";
import { NavCharts } from "@/components/NavCharts";
import { QuarterlyPerformance } from "@/components/QuarterlyPerformance";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RefreshCw } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { cn } from "@/lib/utils";
import { formatNumber, formatPercent, formatUsd } from "@/lib/format";
import { computeStats } from "@/services/stats";
import { useAccounts } from "@/hooks/useAccounts";
import { useNavSnapshots, useQuotesUpdatedAt, useSymbolPrices } from "@/hooks/usePrices";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useTrades } from "@/hooks/useTrades";
import { useProfile } from "@/hooks/useProfile";
import type { Trade } from "@/types/db";

const ACCOUNT_FILTER_KEY = "stock-journal-dashboard-account";

// Secondary stats — a dense strip, deliberately smaller than the overview.
function MiniStat({
  label,
  value,
  tone = "neutral",
}: {
  label: string;
  value: string;
  tone?: "neutral" | "profit" | "loss";
}) {
  return (
    <div>
      <p className="truncate text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-0.5 font-stat text-base",
          tone === "profit" && "text-profit",
          tone === "loss" && "text-loss",
        )}
      >
        {value}
      </p>
    </div>
  );
}

export default function Dashboard() {
  const { t } = useLanguage();
  const { data: allTrades = [], isLoading } = useTrades();
  const { data: accounts = [] } = useAccounts();
  const { data: profile } = useProfile();
  const { data: prices } = useSymbolPrices();
  const { data: snapshots = [] } = useNavSnapshots();
  const { data: quotesUpdatedAt } = useQuotesUpdatedAt();
  const [editing, setEditing] = useState<Trade | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [accountId, setAccountId] = useState<string>(() => localStorage.getItem(ACCOUNT_FILTER_KEY) ?? "all");

  const selectAccount = (id: string) => {
    setAccountId(id);
    localStorage.setItem(ACCOUNT_FILTER_KEY, id);
  };

  const selectedAccount = accounts.find((a) => a.id === accountId) ?? null;
  // A stale persisted id (deleted account) falls back to "all".
  const effectiveAccountId = accountId !== "all" && accounts.length > 0 && !selectedAccount ? "all" : accountId;
  const trades = useMemo(
    () => (effectiveAccountId === "all" ? allTrades : allTrades.filter((tr) => tr.account_id === effectiveAccountId)),
    [allTrades, effectiveAccountId],
  );

  const stats = useMemo(() => computeStats(trades), [trades]);
  const recent = trades.slice(0, 5);
  const currentYear = new Date().getFullYear();
  // Capital resolution: the selected account's own starting capital, then the
  // journal-level capital, then the sum of per-account starting capitals — so
  // users who only filled in account capital still get NAV/charts.
  const accountsCapital = accounts.reduce((acc, a) => acc + (a.starting_capital ?? 0), 0);
  const capital =
    selectedAccount?.starting_capital ??
    profile?.capital ??
    (accountsCapital > 0 ? accountsCapital : null);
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-bold">{t("dash.title")}</h1>
          {accounts.length > 0 && (
            <Select value={effectiveAccountId} onValueChange={selectAccount}>
              <SelectTrigger className="h-9 w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("dash.allAccounts")}</SelectItem>
                {accounts.map((account) => (
                  <SelectItem key={account.id} value={account.id}>
                    {account.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
        <div className="flex items-center gap-2">
          <div className="text-right">
            <Tooltip>
              <TooltipTrigger asChild>
                {/* Quotes refresh automatically after each US close; the
                    button stays visible but inert so the cadence is clear. */}
                <span tabIndex={0}>
                  <Button variant="outline" size="sm" disabled>
                    <RefreshCw className="h-4 w-4" />
                    {t("dash.refreshPrices")}
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent>{t("dash.quotesAuto")}</TooltipContent>
            </Tooltip>
            <p className="mt-0.5 text-[10px] text-muted-foreground">
              {quotesUpdatedAt
                ? `${t("dash.quotesUpdatedAt")} ${new Date(quotesUpdatedAt).toLocaleString(undefined, {
                    month: "2-digit",
                    day: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}`
                : t("dash.quotesNever")}
            </p>
          </div>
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
      </div>

      <AccountOverview trades={trades} capital={capital} riskPct={riskPct} year={currentYear} prices={prices} />

      <div className="grid gap-4 lg:grid-cols-3">
      <Card>
        <CardContent className="grid grid-cols-2 gap-x-6 gap-y-4 p-4 sm:grid-cols-4 lg:grid-cols-2">
          <MiniStat label={t("dash.trades")} value={String(stats.closedCount)} />
          <MiniStat label={t("dash.winRate")} value={formatPercent(stats.winRate)} />
          <MiniStat
            label={t("dash.totalPnl")}
            value={formatUsd(stats.totalPnl)}
            tone={stats.totalPnl > 0 ? "profit" : stats.totalPnl < 0 ? "loss" : "neutral"}
          />
          <MiniStat label={t("dash.openTrades")} value={String(stats.openCount)} />
          <MiniStat
            label={t("dash.avgWinR")}
            value={stats.avgWinR === null ? "—" : `+${stats.avgWinR.toFixed(2)}R`}
            tone={stats.avgWinR !== null ? "profit" : "neutral"}
          />
          <MiniStat
            label={t("dash.avgLossR")}
            value={stats.avgLossR === null ? "—" : `-${stats.avgLossR.toFixed(2)}R`}
            tone={stats.avgLossR !== null ? "loss" : "neutral"}
          />
          <MiniStat
            label={t("dash.expectancy")}
            value={stats.expectancyR === null ? "—" : `${stats.expectancyR >= 0 ? "+" : ""}${stats.expectancyR.toFixed(2)}R`}
            tone={stats.expectancyR === null ? "neutral" : stats.expectancyR >= 0 ? "profit" : "loss"}
          />
          <MiniStat
            label={t("overview.expectancyUsd")}
            value={stats.closedCount > 0 ? formatUsd(stats.totalPnl / stats.closedCount) : "—"}
            tone={
              stats.closedCount === 0 ? "neutral" : stats.totalPnl >= 0 ? "profit" : "loss"
            }
          />
          <MiniStat label={t("dash.profitFactor")} value={formatNumber(stats.profitFactor)} />
        </CardContent>
      </Card>
      <div className="lg:col-span-2">
        <QuarterlyPerformance trades={trades} currentYear={currentYear} />
      </div>
      </div>

      <EquityCurveChart
        trades={trades}
        capital={capital}
        snapshots={trades.length === allTrades.length ? snapshots : []}
      />
      {/* Snapshots are journal-wide: apply them whenever the current view
          covers every trade (all-accounts, or a filter that spans them all). */}
      <NavCharts
        trades={trades}
        capital={capital}
        snapshots={trades.length === allTrades.length ? snapshots : []}
      />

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
