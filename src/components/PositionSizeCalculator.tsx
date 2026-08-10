import { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLanguage } from "@/contexts/LanguageContext";
import { formatPercent, formatUsd } from "@/lib/format";
import { positionSize } from "@/services/stats";

export function PositionSizeCalculator({ oneR, capital }: { oneR: number | null; capital: number | null }) {
  const { t } = useLanguage();
  const [entry, setEntry] = useState("");
  const [stop, setStop] = useState("");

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
        <div className="grid grid-cols-2 gap-3">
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
        </div>

        <div className="rounded-md bg-muted px-3 py-2">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">{t("sizing.shares")}</p>
          <p className="font-stat text-2xl">{result ? result.shares.toLocaleString("en-US") : "—"}</p>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          <div>
            <p className="text-[11px] text-muted-foreground">{t("sizing.riskUsd")}</p>
            <p className="font-stat text-sm">{result ? formatUsd(result.riskAmount) : "—"}</p>
          </div>
          <div>
            <p className="text-[11px] text-muted-foreground">{t("sizing.cost")}</p>
            <p className="font-stat text-sm">{result ? formatUsd(result.cost, { whole: true }) : "—"}</p>
          </div>
          <div>
            <p className="text-[11px] text-muted-foreground">{t("sizing.ofCapital")}</p>
            <p className="font-stat text-sm">
              {result?.capitalPct !== null && result?.capitalPct !== undefined
                ? formatPercent(result.capitalPct)
                : "—"}
            </p>
          </div>
        </div>

        {oneR !== null && oneR > 0 && (
          <p className="text-[11px] text-muted-foreground">
            1R = {formatUsd(oneR)}
            {result && ` · ${t("sizing.riskPerShare")}: ${formatUsd(result.riskPerShare)}`}
          </p>
        )}
        {(!oneR || oneR <= 0) && <p className="text-[11px] text-muted-foreground">{t("overview.setCapital")}</p>}
      </CardContent>
    </Card>
  );
}
