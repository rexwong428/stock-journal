import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";

/** Latest basket rotation (RRG) chart, rendered daily by the report Lambda. */
export function BasketRrg() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { data } = useQuery({
    queryKey: ["basket-rrg-latest"],
    enabled: !!user,
    queryFn: async () => {
      const { data: files, error } = await supabase.storage.from("reports").list("basket-rrg", {
        limit: 1,
        sortBy: { column: "name", order: "desc" },
      });
      if (error) throw error;
      const latest = (files ?? []).find((f) => f.name.endsWith(".png"));
      if (!latest) return null;
      const { data: signed, error: signErr } = await supabase.storage
        .from("reports")
        .createSignedUrl(`basket-rrg/${latest.name}`, 3600);
      if (signErr || !signed?.signedUrl) throw signErr ?? new Error("sign failed");
      return { url: signed.signedUrl, date: latest.name.replace(".png", "") };
    },
  });

  if (!data) return null;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">
          {t("analysis.rrgTitle")} · {data.date}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <img src={data.url} alt="Basket RRG" className="w-full rounded-md" loading="lazy" />
      </CardContent>
    </Card>
  );
}
