import { NavLink, Outlet } from "react-router-dom";
import { Activity, Calculator, LineChart, LogOut, NotebookPen, Settings as SettingsIcon, Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { useIsAnalyst } from "@/hooks/useProfile";
import { cn } from "@/lib/utils";

export function Layout() {
  const { signOut } = useAuth();
  const { t } = useLanguage();
  const { isAnalyst } = useIsAnalyst();

  const navItems = [
    { to: "/", label: t("nav.dashboard"), icon: LineChart, end: true },
    { to: "/trades", label: t("nav.trades"), icon: NotebookPen, end: false },
    { to: "/strategies", label: t("nav.strategies"), icon: Target, end: false },
    { to: "/tools", label: t("nav.tools"), icon: Calculator, end: false },
    // 分析 is analyst-only; RLS returns nothing to everyone else.
    ...(isAnalyst ? [{ to: "/analysis", label: t("nav.analysis"), icon: Activity, end: false }] : []),
    { to: "/settings", label: t("nav.settings"), icon: SettingsIcon, end: false },
  ];

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 border-b border-border bg-card/80 backdrop-blur">
        <div className="container flex h-14 items-center justify-between px-4">
          <div className="flex items-center gap-6">
            <NavLink to="/" className="text-base font-bold tracking-tight">
              Stock<span className="text-primary">Journal</span>
            </NavLink>
            <nav className="flex items-center gap-1">
              {navItems.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    cn(
                      "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                      isActive
                        ? "bg-secondary text-foreground"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    )
                  }
                >
                  <Icon className="h-4 w-4" />
                  <span className="hidden sm:inline">{label}</span>
                </NavLink>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-1">
            <LanguageSwitcher />
            <ThemeToggle />
            <Button variant="ghost" size="icon" className="h-9 w-9" onClick={signOut} aria-label={t("nav.signOut")}>
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>
      <main className="container px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
