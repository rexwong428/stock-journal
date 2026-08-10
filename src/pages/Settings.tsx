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
import type { Broker } from "@/types/db";
import type { Language } from "@/i18n/translations";

export default function Settings() {
  const { user } = useAuth();
  const { t, language, setLanguage } = useLanguage();
  const { theme, setTheme } = useTheme();
  const { data: accounts = [] } = useAccounts();
  const { data: connections = [] } = useIbConnections();
  const addAccount = useAddAccount();

  const [newAccountName, setNewAccountName] = useState("");
  const [newAccountBroker, setNewAccountBroker] = useState<Broker>("manual");

  const onAddAccount = async () => {
    if (!newAccountName.trim()) return;
    try {
      await addAccount.mutateAsync({ name: newAccountName.trim(), broker: newAccountBroker });
      toast.success(t("settings.accountAdded"));
      setNewAccountName("");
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
            <Button size="sm" onClick={onAddAccount} disabled={addAccount.isPending || !newAccountName.trim()}>
              {t("settings.addAccount")}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
