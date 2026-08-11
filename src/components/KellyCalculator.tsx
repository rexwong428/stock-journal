import { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLanguage } from "@/contexts/LanguageContext";
import { formatPercent, formatUsd } from "@/lib/format";
import type { TradeStats } from "@/services/stats";

/** Kelly fraction: p − (1 − p) / b, where p = win rate and b = win/loss ratio. */
export function kellyFraction(winRate: number, rr: number): number | null {
  if (!(winRate >= 0) || winRate > 1 || !(rr > 0)) return null;
  return winRate - (1 - winRate) / rr;
}

export function KellyCalculator({ nav, stats }: { nav: number | null; stats: TradeStats | null }) {
  const { t } = useLanguage();
  const [winRate, setWinRate] = useState("40");
  const [rr, setRr] = useState("2");
  const [fraction, setFraction] = useState("33");

  const result = useMemo(() => {
    const p = Number(winRate) / 100;
    const b = Number(rr);
    const f = Number(fraction) / 100;
    if (!Number.isFinite(p) || !Number.isFinite(b) || !Number.isFinite(f)) return null;
    const kelly = kellyFraction(p, b);
    if (kelly === null || !(f > 0) || f > 1) return null;
    return { kelly, fractional: kelly * f };
  }, [winRate, rr, fraction]);

  // The user's real numbers, for reference next to the manual inputs.
  const actual = useMemo(() => {
    if (!stats || stats.winRate === null) return null;
    const realRr =
      stats.avgWinAmount !== null && stats.avgLossAmount !== null && stats.avgLossAmount > 0
        ? stats.avgWinAmount / stats.avgLossAmount
        : null;
    return { winRate: stats.winRate, rr: realRr };
  }, [stats]);

  const numberField = (id: string, label: string, value: string, onChange: (v: string) => void) => (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs">
        {label}
      </Label>
      <Input id={id} type="number" step="1" className="h-9" value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{t("kelly.title")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-3 gap-3">
          {numberField("kelly-winrate", t("kelly.winRate"), winRate, setWinRate)}
          {numberField("kelly-rr", t("kelly.rr"), rr, setRr)}
          {numberField("kelly-fraction", t("kelly.fraction"), fraction, setFraction)}
        </div>

        {result && result.kelly <= 0 && (
          <p className="rounded-md bg-loss-muted px-3 py-2 text-xs text-loss">{t("kelly.negativeEdge")}</p>
        )}

        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-md bg-muted px-3 py-2">
            <p className="text-[12px] uppercase tracking-wide text-muted-foreground">{t("kelly.position")}</p>
            <p className="font-stat text-xl">{result ? formatPercent(result.kelly) : "—"}</p>
          </div>
          <div className="rounded-md bg-muted px-3 py-2">
            <p className="text-[12px] uppercase tracking-wide text-muted-foreground">{t("kelly.fractionalPosition")}</p>
            <p className="font-stat text-xl">
              {result ? formatPercent(result.fractional) : "—"}
              {result && result.fractional > 0 && nav !== null && nav > 0 && (
                <span className="ml-2 text-sm text-muted-foreground">
                  {formatUsd(nav * result.fractional, { whole: true })}
                </span>
              )}
            </p>
          </div>
        </div>

        {actual && (
          <p className="text-[12px] text-muted-foreground">
            {t("kelly.actualHint")}: {t("kelly.winRate").replace(" %", "")} {formatPercent(actual.winRate)}
            {actual.rr !== null && ` · RR ${actual.rr.toFixed(2)}`}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
