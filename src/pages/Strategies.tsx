import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StrategyRadar } from "@/components/StrategyRadar";
import { useLanguage } from "@/contexts/LanguageContext";
import { formatNumber, formatPercent, formatUsd } from "@/lib/format";
import { computeStrategyStats, radarPoints, type StrategyStats } from "@/services/strategyStats";
import { useStrategies, useCreateStrategy } from "@/hooks/useStrategies";
import { useTrades } from "@/hooks/useTrades";
import { cn } from "@/lib/utils";

export const STRATEGY_COLORS = [
  "#ef4444",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#14b8a6",
  "#3b82f6",
  "#6366f1",
  "#a855f7",
];

function CardStat({ label, value, positive }: { label: string; value: string; positive?: boolean | null }) {
  return (
    <div>
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p
        className={cn(
          "font-stat text-sm",
          positive === true && "text-profit",
          positive === false && "text-loss",
        )}
      >
        {value}
      </p>
    </div>
  );
}

export default function Strategies() {
  const { t } = useLanguage();
  const { data: strategies = [], isLoading } = useStrategies();
  const { data: trades = [] } = useTrades();
  const createStrategy = useCreateStrategy();

  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [color, setColor] = useState(STRATEGY_COLORS[6]);

  const statsByName = useMemo(() => {
    const map = new Map<string, StrategyStats>();
    for (const s of strategies) {
      map.set(s.name, computeStrategyStats(trades.filter((tr) => tr.strategy === s.name)));
    }
    return map;
  }, [strategies, trades]);

  const radarLabels = {
    winRate: t("strategy.winRate"),
    profitFactor: t("strategy.profitFactor"),
    avgWinLoss: t("strategy.avgWinLoss"),
    recovery: t("strategy.recoveryFactor"),
    drawdown: t("strategy.maxDrawdown"),
    consistency: t("strategy.consistency"),
  };

  const onCreate = async () => {
    if (!name.trim()) return;
    try {
      await createStrategy.mutateAsync({ name: name.trim(), color });
      toast.success(t("strategy.saved"));
      setName("");
      setCreating(false);
    } catch {
      toast.error(t("common.error"));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">{t("strategy.title")}</h1>
        <Button size="sm" onClick={() => setCreating((c) => !c)}>
          <Plus className="h-4 w-4" />
          {t("strategy.new")}
        </Button>
      </div>

      {creating && (
        <Card>
          <CardContent className="flex flex-wrap items-end gap-3 p-4">
            <div className="space-y-1">
              <Label htmlFor="strategy-name" className="text-xs">
                {t("strategy.name")}
              </Label>
              <Input
                id="strategy-name"
                autoFocus
                className="h-9 w-52"
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && onCreate()}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">{t("strategy.color")}</Label>
              <div className="flex h-9 items-center gap-1.5">
                {STRATEGY_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={c}
                    className={cn(
                      "h-5 w-5 rounded-full transition-transform",
                      c === color && "scale-125 ring-2 ring-ring ring-offset-1 ring-offset-background",
                    )}
                    style={{ backgroundColor: c }}
                    onClick={() => setColor(c)}
                  />
                ))}
              </div>
            </div>
            <Button size="sm" onClick={onCreate} disabled={createStrategy.isPending || !name.trim()}>
              {t("strategy.create")}
            </Button>
          </CardContent>
        </Card>
      )}

      {!isLoading && strategies.length === 0 && !creating && (
        <p className="py-10 text-center text-sm text-muted-foreground">{t("strategy.empty")}</p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {strategies.map((strategy) => {
          const stats = statsByName.get(strategy.name)!;
          const hasTrades = stats.closedCount > 0;
          return (
            <Link key={strategy.id} to={`/strategies/${strategy.id}`}>
              <Card className="overflow-hidden transition-shadow hover:shadow-md">
                <div
                  className="px-4 py-2 text-sm font-semibold text-white"
                  style={{ backgroundColor: strategy.color }}
                >
                  {strategy.name}
                </div>
                <CardContent className="p-4">
                  <div className="h-44">
                    {hasTrades ? (
                      <StrategyRadar points={radarPoints(stats, radarLabels)} color={strategy.color} compact />
                    ) : (
                      <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                        {t("strategy.noTrades")}
                      </div>
                    )}
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
                    <CardStat
                      label={t("strategy.winRate")}
                      value={stats.winRate === null ? "—" : formatPercent(stats.winRate)}
                      positive={stats.winRate === null ? null : stats.winRate >= 0.5}
                    />
                    <CardStat
                      label={t("strategy.avgWinLoss")}
                      value={stats.avgWinLoss === null ? "—" : formatNumber(stats.avgWinLoss)}
                      positive={stats.avgWinLoss === null ? null : stats.avgWinLoss >= 1}
                    />
                    <CardStat
                      label={t("strategy.profitFactor")}
                      value={stats.profitFactor === null ? "—" : formatNumber(stats.profitFactor)}
                      positive={stats.profitFactor === null ? null : stats.profitFactor >= 1.5}
                    />
                    <CardStat
                      label={t("strategy.maxDrawdown")}
                      value={formatUsd(stats.maxDrawdown)}
                      positive={stats.maxDrawdown === 0 ? null : false}
                    />
                  </div>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
