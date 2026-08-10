import { toast } from "sonner";
import { PositionSizeCalculator } from "@/components/PositionSizeCalculator";
import { useLanguage } from "@/contexts/LanguageContext";
import { useProfile, useUpdateProfile } from "@/hooks/useProfile";
import { useTrades } from "@/hooks/useTrades";
import { computeAccountOverview } from "@/services/stats";

export default function Tools() {
  const { t } = useLanguage();
  const { data: trades = [] } = useTrades();
  const { data: profile } = useProfile();
  const updateProfile = useUpdateProfile();

  const capital = profile?.capital ?? null;
  const riskPct = profile?.risk_pct ?? 3;
  const nav =
    capital && capital > 0
      ? computeAccountOverview(trades, capital, riskPct, new Date().getFullYear()).nav
      : null;

  const onSaveRiskPct = async (pct: number) => {
    try {
      await updateProfile.mutateAsync({ risk_pct: pct });
      toast.success(t("settings.saved"));
    } catch {
      toast.error(t("common.error"));
    }
  };

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{t("nav.tools")}</h1>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <PositionSizeCalculator nav={nav} capital={capital} riskPct={riskPct} onSaveRiskPct={onSaveRiskPct} />
      </div>
    </div>
  );
}
