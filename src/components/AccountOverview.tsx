import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { useLanguage } from "@/contexts/LanguageContext";
import { formatPercent, formatUsd } from "@/lib/format";
import { computeAccountOverview } from "@/services/stats";
import type { Trade } from "@/types/db";
import { cn } from "@/lib/utils";

function GroupTitle({ label, className }: { label: string; className?: string }) {
  return (
    <div className="flex items-center gap-2 pb-1.5">
      <span className={cn("text-[10px] font-semibold uppercase tracking-wider", className)}>{label}</span>
      <div className="flex-1">
        <Separator />
      </div>
    </div>
  );
}

function Row({
  label,
  value,
  sub,
  valueClass,
}: {
  label: string;
  value: string;
  sub?: string;
  valueClass?: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-2 py-1">
      <span className="text-xs uppercase tracking-wide text-muted-foreground">{label}</span>
      <span className="text-right">
        <span className={cn("font-stat text-base", valueClass)}>{value}</span>
        {sub && <span className="ml-1.5 font-stat text-xs text-muted-foreground">{sub}</span>}
      </span>
    </div>
  );
}

/** PDD color bands from the original sheet: <10% fine, 10–15% caution, ≥15% danger. */
function pddClass(pddPct: number | null): string | undefined {
  if (pddPct === null) return undefined;
  if (pddPct >= 0.15) return "text-loss";
  if (pddPct >= 0.1) return "text-warning";
  return "text-profit";
}

export function AccountOverview({
  trades,
  capital,
  riskPct,
  year,
  prices,
}: {
  trades: Trade[];
  capital: number | null;
  riskPct: number;
  year: number;
  prices?: Map<string, number>;
}) {
  const { t } = useLanguage();

  if (!capital || capital <= 0) {
    return (
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">{t("overview.title")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col items-start gap-3">
          <p className="text-sm text-muted-foreground">{t("overview.setCapital")}</p>
          <Button size="sm" variant="outline" asChild>
            <Link to="/settings">{t("overview.goSettings")}</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const o = computeAccountOverview(trades, capital, riskPct, year, prices);
  const pnlClass = (v: number) => (v > 0 ? "text-profit" : v < 0 ? "text-loss" : undefined);
  const marked = o.pricedOpenCount > 0;
  const unpricedOpen = o.openCount - o.pricedOpenCount;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{t("overview.title")}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-x-10 gap-y-4 sm:grid-cols-3">
        <div>
          <GroupTitle label={t("overview.groupFunds")} className="text-primary" />
          <Row label={t("overview.capital")} value={formatUsd(o.capital)} />
          <Row
            label={t("overview.cash")}
            value={formatUsd(o.cash)}
            sub={o.cashPct === null ? undefined : formatPercent(o.cashPct)}
          />
          {marked ? (
            <Row label={t("overview.positionsMarket")} value={formatUsd(o.equityMarket)} sub={`× ${o.openCount}`} />
          ) : (
            <Row label={t("overview.positionsCost")} value={formatUsd(o.equityCost)} sub={`× ${o.openCount}`} />
          )}
          <Row label="NAV" value={formatUsd(o.navMarket)} />
        </div>
        <div>
          <GroupTitle label={t("table.groupPerf")} className="text-profit" />
          <Row
            label={t("overview.ytdPnl")}
            value={formatUsd(o.realizedYtd)}
            sub={formatPercent(o.ytdPct)}
            valueClass={pnlClass(o.realizedYtd)}
          />
          {marked && (
            <Row
              label={t("overview.unrealized")}
              value={formatUsd(o.unrealized)}
              valueClass={pnlClass(o.unrealized)}
            />
          )}
          <Row
            label={t("overview.expectancyUsd")}
            value={o.expectancyUsd === null ? "—" : formatUsd(o.expectancyUsd)}
            valueClass={o.expectancyUsd === null ? undefined : pnlClass(o.expectancyUsd)}
          />
        </div>
        <div>
          <GroupTitle label={t("table.groupRisk")} className="text-loss" />
          <Row label="1R" value={formatUsd(o.oneR)} sub={formatPercent(o.riskPct / 100)} />
          <Row
            label={t("overview.pdd")}
            value={formatUsd(o.pdd)}
            sub={o.pddPct === null ? undefined : formatPercent(o.pddPct)}
            valueClass={pddClass(o.pddPct)}
          />
          <Row label="PDD NAV" value={formatUsd(o.pddNav)} valueClass={pddClass(o.pddPct)} />
        </div>
        <p className="mt-1 text-[11px] text-muted-foreground sm:col-span-3">
          {!marked && t("overview.costBasisNote")}
          {marked && unpricedOpen > 0 && (
            <span className="text-warning">
              ⚠ {unpricedOpen} {t("overview.unpricedSuffix")}
            </span>
          )}
          {o.openWithoutStop > 0 && (
            <span className="ml-2 text-warning">
              ⚠ {o.openWithoutStop} {t("overview.noStopSuffix")}
            </span>
          )}
        </p>
      </CardContent>
    </Card>
  );
}
