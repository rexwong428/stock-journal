import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { StrategyRadar } from "@/components/StrategyRadar";
import { TradesTable } from "@/components/TradesTable";
import { TradeFormDialog } from "@/components/TradeFormDialog";
import { STRATEGY_COLORS } from "@/pages/Strategies";
import { useLanguage } from "@/contexts/LanguageContext";
import { formatNumber, formatPercent, formatUsd } from "@/lib/format";
import { computeStrategyStats, radarPoints } from "@/services/strategyStats";
import { useDeleteStrategy, useStrategies, useUpdateStrategy } from "@/hooks/useStrategies";
import { useTrades } from "@/hooks/useTrades";
import type { Trade } from "@/types/db";
import { cn } from "@/lib/utils";

function StatBox({ label, value, tone }: { label: string; value: string; tone?: "profit" | "loss" | null }) {
  return (
    <div className="rounded-md border border-border p-3">
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={cn("font-stat text-lg", tone === "profit" && "text-profit", tone === "loss" && "text-loss")}>
        {value}
      </p>
    </div>
  );
}

export default function StrategyDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { data: strategies = [], isLoading } = useStrategies();
  const { data: trades = [] } = useTrades();
  const updateStrategy = useUpdateStrategy();
  const deleteStrategy = useDeleteStrategy();

  const strategy = strategies.find((s) => s.id === id) ?? null;

  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [color, setColor] = useState("");
  const [notes, setNotes] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [tradeDialog, setTradeDialog] = useState<Trade | null>(null);
  const [tradeDialogOpen, setTradeDialogOpen] = useState(false);

  const strategyTrades = useMemo(
    () => (strategy ? trades.filter((tr) => tr.strategy === strategy.name) : []),
    [strategy, trades],
  );
  const stats = useMemo(() => computeStrategyStats(strategyTrades), [strategyTrades]);

  if (!strategy) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" size="sm" asChild>
          <Link to="/strategies">
            <ArrowLeft className="h-4 w-4" />
            {t("strategy.title")}
          </Link>
        </Button>
        {!isLoading && <p className="py-10 text-center text-sm text-muted-foreground">{t("strategy.notFound")}</p>}
      </div>
    );
  }

  const startEdit = () => {
    setName(strategy.name);
    setColor(strategy.color);
    setNotes(strategy.notes ?? "");
    setEditing(true);
  };

  const onSave = async () => {
    if (!name.trim()) return;
    try {
      await updateStrategy.mutateAsync({
        id: strategy.id,
        previousName: strategy.name,
        values: { name: name.trim(), color, notes: notes.trim() || null },
      });
      toast.success(t("strategy.saved"));
      setEditing(false);
    } catch {
      toast.error(t("common.error"));
    }
  };

  const onDelete = async () => {
    try {
      await deleteStrategy.mutateAsync(strategy.id);
      toast.success(t("trades.deleted"));
      navigate("/strategies");
    } catch {
      toast.error(t("common.error"));
    }
  };

  const radarLabels = {
    winRate: t("strategy.winRate"),
    profitFactor: t("strategy.profitFactor"),
    avgWinLoss: t("strategy.avgWinLoss"),
    recovery: t("strategy.recoveryFactor"),
    drawdown: t("strategy.maxDrawdown"),
    consistency: t("strategy.consistency"),
  };

  const infinity = (v: number | null, digits = 2) => (v === null ? "—" : formatNumber(v, digits));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" className="h-8 w-8" asChild>
            <Link to="/strategies" aria-label={t("strategy.title")}>
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          {editing ? (
            <Input value={name} onChange={(e) => setName(e.target.value)} className="h-9 w-56" autoFocus />
          ) : (
            <h1 className="flex items-center gap-2 text-xl font-bold">
              <span className="inline-block h-3 w-3 rounded-full" style={{ backgroundColor: strategy.color }} />
              {strategy.name}
            </h1>
          )}
        </div>
        <div className="flex items-center gap-2">
          {editing ? (
            <>
              <div className="flex items-center gap-1.5">
                {STRATEGY_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={c}
                    className={cn(
                      "h-4 w-4 rounded-full",
                      c === color && "scale-125 ring-2 ring-ring ring-offset-1 ring-offset-background",
                    )}
                    style={{ backgroundColor: c }}
                    onClick={() => setColor(c)}
                  />
                ))}
              </div>
              <Button variant="outline" size="sm" onClick={() => setEditing(false)}>
                {t("common.cancel")}
              </Button>
              <Button size="sm" onClick={onSave} disabled={updateStrategy.isPending || !name.trim()}>
                {t("common.save")}
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" size="sm" onClick={startEdit}>
                <Pencil className="h-4 w-4" />
                {t("common.edit")}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(true)}>
                <Trash2 className="h-4 w-4" />
                {t("strategy.delete")}
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">{t("strategy.performance")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-56">
              {stats.closedCount > 0 ? (
                <StrategyRadar points={radarPoints(stats, radarLabels)} color={strategy.color} />
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                  {t("strategy.noTrades")}
                </div>
              )}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
              <StatBox label={t("strategy.trades")} value={String(stats.tradeCount)} />
              <StatBox label={t("strategy.wl")} value={`${stats.wins} / ${stats.losses}`} />
              <StatBox
                label={t("strategy.winRate")}
                value={stats.winRate === null ? "—" : formatPercent(stats.winRate)}
              />
              <StatBox label={t("strategy.profitFactor")} value={infinity(stats.profitFactor)} />
              <StatBox label={t("strategy.avgWinLoss")} value={infinity(stats.avgWinLoss)} />
              <StatBox
                label={t("strategy.maxDrawdown")}
                value={formatUsd(stats.maxDrawdown)}
                tone={stats.maxDrawdown < 0 ? "loss" : null}
              />
              <StatBox label={t("strategy.recoveryFactor")} value={infinity(stats.recoveryFactor)} />
              <StatBox
                label={t("strategy.consistency")}
                value={stats.consistency === null ? "—" : `${stats.consistency}%`}
              />
              <StatBox
                label={t("strategy.totalPnl")}
                value={formatUsd(stats.totalPnl)}
                tone={stats.totalPnl > 0 ? "profit" : stats.totalPnl < 0 ? "loss" : null}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">{t("strategy.notes")}</CardTitle>
          </CardHeader>
          <CardContent>
            {editing ? (
              <Textarea
                rows={12}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t("strategy.notesPlaceholder")}
              />
            ) : strategy.notes ? (
              <p className="whitespace-pre-wrap text-sm">{strategy.notes}</p>
            ) : (
              <button
                type="button"
                className="text-sm text-muted-foreground underline-offset-2 hover:underline"
                onClick={startEdit}
              >
                {t("strategy.notesPlaceholder")}
              </button>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="p-0 sm:p-2">
          <TradesTable
            trades={strategyTrades}
            variant="full"
            emptyText={t("strategy.noTrades")}
            onRowClick={(trade) => {
              setTradeDialog(trade);
              setTradeDialogOpen(true);
            }}
          />
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={t("strategy.delete")}
        description={t("strategy.deleteConfirm")}
        destructive
        onConfirm={() => void onDelete()}
      />
      <TradeFormDialog open={tradeDialogOpen} onOpenChange={setTradeDialogOpen} trade={tradeDialog} />
    </div>
  );
}
