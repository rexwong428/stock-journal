import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLanguage } from "@/contexts/LanguageContext";
import { formatPercent, formatUsd } from "@/lib/format";
import { positionSize } from "@/services/stats";

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * 1R position sizing. The risk unit floats with NAV: 1R = NAV × risk %, and
 * the % is editable right here (persisted to the profile via onSaveRiskPct).
 */
export function PositionSizeCalculator({
  nav,
  capital,
  riskPct,
  onSaveRiskPct,
}: {
  nav: number | null;
  capital: number | null;
  riskPct: number;
  onSaveRiskPct: (pct: number) => void;
}) {
  const { t } = useLanguage();
  const [entry, setEntry] = useState("");
  const [stop, setStop] = useState("");
  const [pctInput, setPctInput] = useState(String(riskPct));
  const [editingPct, setEditingPct] = useState(false);

  // Sync from the profile only while the user is NOT mid-edit — otherwise a
  // background refetch can overwrite (or interleave with) their typing.
  useEffect(() => {
    if (!editingPct) setPctInput(String(riskPct));
  }, [riskPct, editingPct]);

  const pct = Number(pctInput);
  const pctValid = Number.isFinite(pct) && pct > 0 && pct <= 100;
  const oneR = nav !== null && nav > 0 && pctValid ? round2((nav * pct) / 100) : null;

  const persistPct = () => {
    if (pctValid && pct !== riskPct) onSaveRiskPct(pct);
  };

  const result = useMemo(() => {
    const e = Number(entry);
    const s = Number(stop);
    if (!entry || !stop || !Number.isFinite(e) || !Number.isFinite(s) || !oneR) return null;
    return positionSize(e, s, oneR, capital);
  }, [entry, stop, oneR, capital]);

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{t("sizing.title")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-3 gap-3">
          <div className="space-y-1">
            <Label htmlFor="sizing-entry" className="text-xs">
              {t("trade.entryPrice")}
            </Label>
            <Input
              id="sizing-entry"
              type="number"
              step="0.01"
              className="h-9"
              value={entry}
              onChange={(e) => setEntry(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sizing-stop" className="text-xs">
              {t("sizing.sl")}
            </Label>
            <Input
              id="sizing-stop"
              type="number"
              step="0.01"
              className="h-9"
              value={stop}
              onChange={(e) => setStop(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sizing-pct" className="text-xs">
              {t("sizing.riskPct")}
            </Label>
            <Input
              id="sizing-pct"
              type="number"
              step="0.5"
              min="0.1"
              max="100"
              className="h-9"
              value={pctInput}
              onFocus={() => setEditingPct(true)}
              onChange={(e) => setPctInput(e.target.value)}
              onBlur={() => {
                setEditingPct(false);
                persistPct();
              }}
            />
          </div>
        </div>

        <div className="rounded-md bg-muted px-3 py-2">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">{t("sizing.shares")}</p>
          <p className="font-stat text-2xl">{result ? result.shares.toLocaleString("en-US") : "—"}</p>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          <div>
            <p className="text-[12px] text-muted-foreground">{t("sizing.riskUsd")}</p>
            <p className="font-stat text-sm">{result ? formatUsd(result.riskAmount) : "—"}</p>
          </div>
          <div>
            <p className="text-[12px] text-muted-foreground">{t("sizing.cost")}</p>
            <p className="font-stat text-sm">{result ? formatUsd(result.cost, { whole: true }) : "—"}</p>
          </div>
          <div>
            <p className="text-[12px] text-muted-foreground">{t("sizing.ofCapital")}</p>
            <p className="font-stat text-sm">
              {result?.capitalPct !== null && result?.capitalPct !== undefined
                ? formatPercent(result.capitalPct)
                : "—"}
            </p>
          </div>
        </div>

        {oneR !== null && nav !== null ? (
          <p className="text-[12px] text-muted-foreground">
            NAV {formatUsd(nav)} × {pctValid ? formatPercent(pct / 100) : "—"} = 1R {formatUsd(oneR)}
            {result && ` · ${t("sizing.riskPerShare")}: ${formatUsd(result.riskPerShare)}`}
          </p>
        ) : (
          <p className="text-[12px] text-muted-foreground">{t("overview.setCapital")}</p>
        )}
      </CardContent>
    </Card>
  );
}
