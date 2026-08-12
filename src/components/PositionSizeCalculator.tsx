import { useEffect, useMemo, useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLanguage } from "@/contexts/LanguageContext";
import { formatPercent, formatUsd } from "@/lib/format";
import { positionSize } from "@/services/stats";

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * 1R position sizing. Risk is entered either as a % of NAV (the default —
 * the profile's setting, editable here and persisted via onSaveRiskPct) or as
 * a flat dollar amount for a one-off. Dollar mode is deliberately transient:
 * it stays until the page reloads, then falls back to the saved %.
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
  const [mode, setMode] = useState<"pct" | "usd">("pct");
  const [pctInput, setPctInput] = useState(String(riskPct));
  const [usdInput, setUsdInput] = useState("");
  const [editingPct, setEditingPct] = useState(false);

  // Sync from the profile only when the profile value actually changed, and
  // only while the user is NOT mid-edit. Reacting to the editingPct flip alone
  // would stomp what they just typed: blur fires setEditingPct(false) before
  // the save round-trips, so the prop is still the OLD % at that moment.
  const syncedPct = useRef(riskPct);
  useEffect(() => {
    if (riskPct === syncedPct.current || editingPct) return;
    syncedPct.current = riskPct;
    setPctInput(String(riskPct));
  }, [riskPct, editingPct]);

  const pct = Number(pctInput);
  const pctValid = Number.isFinite(pct) && pct > 0 && pct <= 100;
  const navR = nav !== null && nav > 0 && pctValid ? round2((nav * pct) / 100) : null;

  const usd = Number(usdInput);
  const usdValid = usdInput.trim() !== "" && Number.isFinite(usd) && usd > 0;
  const oneR = mode === "pct" ? navR : usdValid ? round2(usd) : null;
  // Dollar mode still reports what that risk is as a share of NAV.
  const impliedPct = mode === "usd" && oneR !== null && nav !== null && nav > 0 ? oneR / nav : null;

  const persistPct = () => {
    if (pctValid && pct !== riskPct) onSaveRiskPct(pct);
  };

  const switchMode = (next: "pct" | "usd") => {
    if (next === mode) return;
    // Seed the dollar field with the current 1R so switching starts from the
    // configured risk rather than an empty box.
    if (next === "usd" && usdInput.trim() === "" && navR !== null) setUsdInput(String(navR));
    setMode(next);
  };

  const result = useMemo(() => {
    const e = Number(entry);
    const s = Number(stop);
    if (!entry || !stop || !Number.isFinite(e) || !Number.isFinite(s) || !oneR) return null;
    return positionSize(e, s, oneR, capital);
  }, [entry, stop, oneR, capital]);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{t("sizing.title")}</CardTitle>
        <Tabs value={mode} onValueChange={(v) => switchMode(v as "pct" | "usd")}>
          <TabsList className="h-8">
            <TabsTrigger value="pct" className="px-2.5 py-1 text-xs">
              %
            </TabsTrigger>
            <TabsTrigger value="usd" className="px-2.5 py-1 text-xs">
              $
            </TabsTrigger>
          </TabsList>
        </Tabs>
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
            <Label htmlFor="sizing-risk" className="text-xs">
              {mode === "pct" ? t("sizing.riskPct") : t("sizing.riskUsd")}
            </Label>
            {mode === "pct" ? (
              <Input
                id="sizing-risk"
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
            ) : (
              <Input
                id="sizing-risk"
                type="number"
                step="10"
                min="0"
                className="h-9"
                value={usdInput}
                onChange={(e) => setUsdInput(e.target.value)}
              />
            )}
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

        {oneR !== null ? (
          <p className="text-[12px] text-muted-foreground">
            {mode === "pct" && nav !== null
              ? `NAV ${formatUsd(nav)} × ${formatPercent(pct / 100)} = 1R ${formatUsd(oneR)}`
              : impliedPct !== null && nav !== null
                ? `1R ${formatUsd(oneR)} = NAV ${formatUsd(nav)} × ${formatPercent(impliedPct)}`
                : `1R ${formatUsd(oneR)}`}
            {result && ` · ${t("sizing.riskPerShare")}: ${formatUsd(result.riskPerShare)}`}
          </p>
        ) : (
          <p className="text-[12px] text-muted-foreground">
            {mode === "pct" ? t("overview.setCapital") : t("sizing.enterRiskUsd")}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
