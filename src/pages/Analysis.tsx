import { CheckCircle2, MinusCircle, XCircle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BasketReports } from "@/components/BasketReports";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useLanguage } from "@/contexts/LanguageContext";
import { useMarketBreadth } from "@/hooks/useMarketBreadth";
import { classifyRegime, type Regime } from "@/lib/breadth";
import { cn } from "@/lib/utils";
import type { MarketBreadthRow } from "@/types/db";

const REGIME_STYLE: Record<Regime, { card: string; title: string }> = {
  work: { card: "border-profit/50 bg-profit/[0.06]", title: "text-profit" },
  selective: { card: "border-warning/50 bg-warning/[0.07]", title: "text-warning" },
  fail: { card: "border-loss/50 bg-loss/[0.06]", title: "text-loss" },
};

function RegimeCard({
  active,
  icon,
  title,
  desc,
  action,
  tone,
}: {
  active: boolean;
  icon: React.ReactNode;
  title: string;
  desc: string;
  action: string;
  tone: Regime;
}) {
  return (
    <Card className={cn("transition-opacity", active ? REGIME_STYLE[tone].card : "opacity-45")}>
      <CardContent className="space-y-2 p-4">
        <div className={cn("flex items-center gap-2 font-semibold", REGIME_STYLE[tone].title)}>
          {icon}
          {title}
        </div>
        <p className="text-sm text-muted-foreground">{desc}</p>
        <p className={cn("text-xs font-medium", REGIME_STYLE[tone].title)}>{action}</p>
      </CardContent>
    </Card>
  );
}

const fmt = (v: number | null) => (v === null ? "—" : v.toLocaleString("en-US"));
const fmtRatio = (v: number | null) => (v === null ? "—" : v.toFixed(2));

/** Sheet-style conditional tint: the dominant side of each pair lights up. */
function pairClass(mine: number | null, other: number | null, side: "up" | "down"): string | undefined {
  if (mine === null || other === null) return undefined;
  if (mine === other) return undefined;
  const dominant = mine > other;
  if (!dominant) return undefined;
  return side === "up" ? "bg-profit/[0.14]" : "bg-loss/[0.14]";
}

function ratioClass(v: number | null): string | undefined {
  if (v === null) return undefined;
  return v >= 1 ? "bg-profit/[0.14] text-profit" : "bg-loss/[0.14] text-loss";
}

export default function Analysis() {
  const { t } = useLanguage();
  const { data: rows = [], isLoading } = useMarketBreadth(40);
  const latest: MarketBreadthRow | undefined = rows[0];
  const regime = latest ? classifyRegime(latest) : "selective";

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold">{t("analysis.title")}</h1>

      <div className="grid gap-4 sm:grid-cols-3">
        <RegimeCard
          active={regime === "work"}
          tone="work"
          icon={<CheckCircle2 className="h-5 w-5" />}
          title={t("analysis.workTitle")}
          desc={t("analysis.workDesc")}
          action={t("analysis.workAction")}
        />
        <RegimeCard
          active={regime === "selective"}
          tone="selective"
          icon={<MinusCircle className="h-5 w-5" />}
          title={t("analysis.selectiveTitle")}
          desc={t("analysis.selectiveDesc")}
          action={t("analysis.selectiveAction")}
        />
        <RegimeCard
          active={regime === "fail"}
          tone="fail"
          icon={<XCircle className="h-5 w-5" />}
          title={t("analysis.failTitle")}
          desc={t("analysis.failDesc")}
          action={t("analysis.failAction")}
        />
      </div>

      <BasketReports />

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">{t("analysis.title")}</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="h-9" />
              ))}
            </div>
          ) : rows.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">{t("analysis.noData")}</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="border-b-0 hover:bg-transparent">
                    <TableHead className="h-7" />
                    <TableHead
                      colSpan={4}
                      className="h-7 text-[11px] font-semibold uppercase tracking-wider text-primary bg-primary/[0.05]"
                    >
                      {t("analysis.primaryGroup")}
                    </TableHead>
                    <TableHead
                      colSpan={10}
                      className="h-7 text-[11px] font-semibold uppercase tracking-wider text-warning bg-warning/[0.07]"
                    >
                      {t("analysis.secondaryGroup")}
                    </TableHead>
                    <TableHead colSpan={3} className="h-7" />
                  </TableRow>
                  <TableRow>
                    <TableHead>{t("analysis.date")}</TableHead>
                    <TableHead className="text-right bg-primary/[0.05]">{t("analysis.up4")}</TableHead>
                    <TableHead className="text-right bg-primary/[0.05]">{t("analysis.down4")}</TableHead>
                    <TableHead className="text-right bg-primary/[0.05]">{t("analysis.ratio5")}</TableHead>
                    <TableHead className="text-right bg-primary/[0.05]">{t("analysis.ratio10")}</TableHead>
                    <TableHead className="text-right bg-warning/[0.07]">{t("analysis.up25q")}</TableHead>
                    <TableHead className="text-right bg-warning/[0.07]">{t("analysis.down25q")}</TableHead>
                    <TableHead className="text-right bg-warning/[0.07]">{t("analysis.up25m")}</TableHead>
                    <TableHead className="text-right bg-warning/[0.07]">{t("analysis.down25m")}</TableHead>
                    <TableHead className="text-right bg-warning/[0.07]">{t("analysis.up50m")}</TableHead>
                    <TableHead className="text-right bg-warning/[0.07]">{t("analysis.down50m")}</TableHead>
                    <TableHead className="text-right bg-warning/[0.07]">{t("analysis.up13")}</TableHead>
                    <TableHead className="text-right bg-warning/[0.07]">{t("analysis.down13")}</TableHead>
                    <TableHead className="text-right bg-warning/[0.07]">{t("analysis.up20")}</TableHead>
                    <TableHead className="text-right bg-warning/[0.07]">{t("analysis.down20")}</TableHead>
                    <TableHead className="text-right">{t("analysis.universe")}</TableHead>
                    <TableHead className="text-right">T2108</TableHead>
                    <TableHead className="text-right">SPY</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => (
                    <TableRow key={row.trade_date}>
                      <TableCell className="whitespace-nowrap font-medium">{row.trade_date}</TableCell>
                      <TableCell className={cn("text-right font-stat", pairClass(row.up4, row.down4, "up"))}>
                        {fmt(row.up4)}
                      </TableCell>
                      <TableCell className={cn("text-right font-stat", pairClass(row.down4, row.up4, "down"))}>
                        {fmt(row.down4)}
                      </TableCell>
                      <TableCell className={cn("text-right font-stat", ratioClass(row.ratio5))}>
                        {fmtRatio(row.ratio5)}
                      </TableCell>
                      <TableCell className={cn("text-right font-stat", ratioClass(row.ratio10))}>
                        {fmtRatio(row.ratio10)}
                      </TableCell>
                      <TableCell className={cn("text-right font-stat", pairClass(row.up25q, row.down25q, "up"))}>
                        {fmt(row.up25q)}
                      </TableCell>
                      <TableCell className={cn("text-right font-stat", pairClass(row.down25q, row.up25q, "down"))}>
                        {fmt(row.down25q)}
                      </TableCell>
                      <TableCell className={cn("text-right font-stat", pairClass(row.up25m, row.down25m, "up"))}>
                        {fmt(row.up25m)}
                      </TableCell>
                      <TableCell className={cn("text-right font-stat", pairClass(row.down25m, row.up25m, "down"))}>
                        {fmt(row.down25m)}
                      </TableCell>
                      <TableCell className={cn("text-right font-stat", pairClass(row.up50m, row.down50m, "up"))}>
                        {fmt(row.up50m)}
                      </TableCell>
                      <TableCell className={cn("text-right font-stat", pairClass(row.down50m, row.up50m, "down"))}>
                        {fmt(row.down50m)}
                      </TableCell>
                      <TableCell className={cn("text-right font-stat", pairClass(row.up13_34, row.down13_34, "up"))}>
                        {fmt(row.up13_34)}
                      </TableCell>
                      <TableCell className={cn("text-right font-stat", pairClass(row.down13_34, row.up13_34, "down"))}>
                        {fmt(row.down13_34)}
                      </TableCell>
                      <TableCell className={cn("text-right font-stat", pairClass(row.up20_5, row.down20_5, "up"))}>
                        {fmt(row.up20_5)}
                      </TableCell>
                      <TableCell className={cn("text-right font-stat", pairClass(row.down20_5, row.up20_5, "down"))}>
                        {fmt(row.down20_5)}
                      </TableCell>
                      <TableCell className="text-right font-stat text-muted-foreground">{fmt(row.universe)}</TableCell>
                      <TableCell className="text-right font-stat">{fmtRatio(row.t2108)}</TableCell>
                      <TableCell className="text-right font-stat">
                        {row.spx === null ? "—" : row.spx.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <p className="mt-3 text-[12px] text-muted-foreground">{t("analysis.footnote")}</p>
        </CardContent>
      </Card>
    </div>
  );
}
