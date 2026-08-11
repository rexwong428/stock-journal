import { useQuery } from "@tanstack/react-query";
import { FileText } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";

/** Daily basket-report PDFs (reports bucket, basket/YYYY-MM-DD.pdf). */
export function BasketReports() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { data: files = [] } = useQuery({
    queryKey: ["basket-reports"],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from("reports").list("basket", {
        limit: 30,
        sortBy: { column: "name", order: "desc" },
      });
      if (error) throw error;
      return (data ?? []).filter((f) => f.name.endsWith(".pdf"));
    },
  });

  const openReport = async (name: string) => {
    const { data, error } = await supabase.storage.from("reports").createSignedUrl(`basket/${name}`, 120);
    if (error || !data?.signedUrl) {
      toast.error(t("common.error"));
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener");
  };

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{t("analysis.reports")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {files.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("analysis.reportsEmpty")}</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {files.map((f) => (
              <Button
                key={f.name}
                variant="outline"
                size="sm"
                className="font-stat"
                onClick={() => void openReport(f.name)}
              >
                <FileText className="h-4 w-4" />
                {f.name.replace(".pdf", "")}
              </Button>
            ))}
          </div>
        )}
        <p className="text-[12px] text-muted-foreground">{t("analysis.reportsHint")}</p>
      </CardContent>
    </Card>
  );
}
