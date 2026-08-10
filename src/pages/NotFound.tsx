import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/LanguageContext";

export default function NotFound() {
  const { t } = useLanguage();
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background">
      <p className="font-stat text-6xl text-muted-foreground">404</p>
      <p className="text-muted-foreground">{t("common.notFoundTitle")}</p>
      <Button asChild variant="outline">
        <Link to="/">{t("common.backHome")}</Link>
      </Button>
    </div>
  );
}
