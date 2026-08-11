import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Loader2 } from "lucide-react";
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

  const [pending, setPending] = useState<string | null>(null);

  const downloadReport = async (name: string) => {
    setPending(name);
    // The `download` option makes Storage answer with Content-Disposition:
    // attachment — the anchor's own download attribute is ignored on a
    // cross-origin URL, so the header is what actually saves the file.
    const { data, error } = await supabase.storage
      .from("reports")
      .createSignedUrl(`basket/${name}`, 120, { download: `Basket_Report_${name}` });
    setPending(null);
    if (error || !data?.signedUrl) {
      toast.error(t("common.error"));
      return;
    }
    const a = document.createElement("a");
    a.href = data.signedUrl;
    a.rel = "noopener";
    a.download = `Basket_Report_${name}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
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
                disabled={pending === f.name}
                onClick={() => void downloadReport(f.name)}
              >
                {pending === f.name ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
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
