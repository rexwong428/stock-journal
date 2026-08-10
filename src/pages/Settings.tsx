import { useState } from "react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { IbConnectionCard } from "@/components/IbConnectionCard";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAccounts, useAddAccount } from "@/hooks/useAccounts";
import { useIbConnections } from "@/hooks/useIbConnection";
import { useProfile, useUpdateProfile } from "@/hooks/useProfile";
import { useEffect } from "react";
import type { Broker } from "@/types/db";
import type { Language } from "@/i18n/translations";

export default function Settings() {
  const { user } = useAuth();
  const { t, language, setLanguage } = useLanguage();
  const { theme, setTheme } = useTheme();
  const { data: accounts = [] } = useAccounts();
  const { data: connections = [] } = useIbConnections();
  const { data: profile } = useProfile();
  const addAccount = useAddAccount();
  const updateProfile = useUpdateProfile();

  const [newAccountName, setNewAccountName] = useState("");
  const [newAccountBroker, setNewAccountBroker] = useState<Broker>("manual");
  const [newAccountCapital, setNewAccountCapital] = useState("");
  const [capital, setCapital] = useState("");
  const [riskPct, setRiskPct] = useState("");

  useEffect(() => {
    if (profile) {
      setCapital(profile.capital === null ? "" : String(profile.capital));
      setRiskPct(String(profile.risk_pct));
    }
  }, [profile]);

  const onSaveCapital = async () => {
    const capitalNum = capital.trim() === "" ? null : Number(capital);
    const riskNum = Number(riskPct);
    if (capitalNum !== null && (!Number.isFinite(capitalNum) || capitalNum <= 0)) return;
    if (!Number.isFinite(riskNum) || riskNum <= 0 || riskNum > 100) return;
    try {
      await updateProfile.mutateAsync({ capital: capitalNum, risk_pct: riskNum });
      toast.success(t("settings.saved"));
    } catch {
      toast.error(t("common.error"));
    }
  };

  const onAddAccount = async () => {
    if (!newAccountName.trim()) return;
    const capitalNum = newAccountCapital.trim() === "" ? null : Number(newAccountCapital);
    if (capitalNum !== null && (!Number.isFinite(capitalNum) || capitalNum <= 0)) return;
    try {
      await addAccount.mutateAsync({
        name: newAccountName.trim(),
        broker: newAccountBroker,
        startingCapital: capitalNum,
      });
      toast.success(t("settings.accountAdded"));
      setNewAccountName("");
      setNewAccountCapital("");
    } catch {
      toast.error(t("common.error"));
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-xl font-bold">{t("settings.title")}</h1>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">{t("settings.profile")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">{user?.email}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="settings-capital" className="text-xs">
                {t("settings.capital")}
              </Label>
              <Input
                id="settings-capital"
                type="number"
                step="100"
                className="h-9"
                value={capital}
                onChange={(e) => setCapital(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="settings-risk" className="text-xs">
                {t("settings.riskPct")}
              </Label>
              <div className="flex gap-2">
                <Input
                  id="settings-risk"
                  type="number"
                  step="0.5"
                  className="h-9 w-24"
                  value={riskPct}
                  onChange={(e) => setRiskPct(e.target.value)}
                />
                <Button size="sm" className="h-9" onClick={onSaveCapital} disabled={updateProfile.isPending}>
                  {t("common.save")}
                </Button>
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">{t("settings.language")}</Label>
              <Select value={language} onValueChange={(v) => setLanguage(v as Language)}>
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="zh-Hant">繁體中文</SelectItem>
                  <SelectItem value="zh-Hans">简体中文</SelectItem>
                  <SelectItem value="en">English</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">{t("settings.theme")}</Label>
              <Select value={theme ?? "system"} onValueChange={setTheme}>
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="light">{t("settings.themeLight")}</SelectItem>
                  <SelectItem value="dark">{t("settings.themeDark")}</SelectItem>
                  <SelectItem value="system">{t("settings.themeSystem")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">{t("settings.accounts")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {accounts.length === 0 && <p className="text-sm text-muted-foreground">{t("settings.noAccounts")}</p>}

          {accounts.map((account) => (
            <div key={account.id} className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium">{account.name}</p>
                <p className="text-xs text-muted-foreground">
                  {account.broker === "ibkr" ? t("settings.brokerIbkr") : t("settings.brokerManual")}
                </p>
              </div>
              {account.broker === "ibkr" && (
                <IbConnectionCard
                  account={account}
                  connection={connections.find((c) => c.account_id === account.id) ?? null}
                />
              )}
            </div>
          ))}

          <Separator />

          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label className="text-xs">{t("settings.accountName")}</Label>
              <Input
                value={newAccountName}
                onChange={(e) => setNewAccountName(e.target.value)}
                className="h-9 w-44"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">{t("settings.broker")}</Label>
              <Select value={newAccountBroker} onValueChange={(v) => setNewAccountBroker(v as Broker)}>
                <SelectTrigger className="h-9 w-52">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="manual">{t("settings.brokerManual")}</SelectItem>
                  <SelectItem value="ibkr">{t("settings.brokerIbkr")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">{t("settings.startingCapital")}</Label>
              <Input
                type="number"
                step="100"
                className="h-9 w-40"
                value={newAccountCapital}
                onChange={(e) => setNewAccountCapital(e.target.value)}
              />
            </div>
            <Button size="sm" onClick={onAddAccount} disabled={addAccount.isPending || !newAccountName.trim()}>
              {t("settings.addAccount")}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
