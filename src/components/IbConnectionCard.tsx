import { useState } from "react";
import { RefreshCw, Unplug } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useLanguage } from "@/contexts/LanguageContext";
import { ibErrorKey, useIbConnect, useIbDisconnect, useIbSync } from "@/hooks/useIbConnection";
import type { IbConnection, TradingAccount } from "@/types/db";

export function IbConnectionCard({
  account,
  connection,
}: {
  account: TradingAccount;
  connection: IbConnection | null;
}) {
  const { t } = useLanguage();
  const connect = useIbConnect();
  const sync = useIbSync();
  const disconnect = useIbDisconnect();
  const [token, setToken] = useState("");
  const [queryId, setQueryId] = useState("");
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  const errorToast = (e: unknown) => {
    const key = ibErrorKey(e);
    if (key) {
      toast.error(t(key));
    } else {
      toast.error(`${t("ib.syncError")}: ${e instanceof Error ? e.message : ""}`);
    }
  };

  const onConnect = async () => {
    if (!token.trim() || !queryId.trim()) return;
    try {
      await connect.mutateAsync({ accountId: account.id, token: token.trim(), queryId: queryId.trim() });
      toast.success(t("ib.syncDone"));
      setToken("");
      setQueryId("");
    } catch (e) {
      errorToast(e);
    }
  };

  const onSync = async () => {
    try {
      await sync.mutateAsync({ accountId: account.id });
      toast.success(t("ib.syncDone"));
    } catch (e) {
      errorToast(e);
    }
  };

  const onDisconnect = async () => {
    try {
      await disconnect.mutateAsync({ accountId: account.id });
      toast.success(t("ib.disconnected"));
    } catch (e) {
      errorToast(e);
    }
  };

  if (!connection) {
    return (
      <div className="space-y-3 rounded-md border border-border p-3">
        <p className="text-sm text-muted-foreground">{t("ib.description")}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label className="text-xs">{t("ib.token")}</Label>
            <Input value={token} onChange={(e) => setToken(e.target.value)} className="h-9" autoComplete="off" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">{t("ib.queryId")}</Label>
            <Input value={queryId} onChange={(e) => setQueryId(e.target.value)} className="h-9" autoComplete="off" />
          </div>
        </div>
        <Button size="sm" onClick={onConnect} disabled={connect.isPending || !token.trim() || !queryId.trim()}>
          {connect.isPending ? t("ib.syncing") : t("ib.connect")}
        </Button>
      </div>
    );
  }

  const busy = sync.isPending || connection.status === "syncing";

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-3">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <Badge
            variant={connection.status === "active" || connection.status === "syncing" ? "default" : "destructive"}
          >
            {connection.status === "syncing"
              ? t("ib.syncing")
              : connection.status === "active"
                ? t("ib.connected")
                : t("ib.statusError")}
          </Badge>
          <span className="text-xs text-muted-foreground">
            {t("ib.queryId")}: {connection.flex_query_id}
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          {t("ib.lastSynced")}:{" "}
          {connection.last_synced_at ? new Date(connection.last_synced_at).toLocaleString() : t("ib.never")}
        </p>
        {connection.last_error && <p className="text-xs text-destructive">{connection.last_error}</p>}
      </div>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" onClick={onSync} disabled={busy}>
          <RefreshCw className={busy ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
          {busy ? t("ib.syncing") : t("ib.syncNow")}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setConfirmDisconnect(true)} disabled={disconnect.isPending}>
          <Unplug className="h-4 w-4" />
          {t("ib.disconnect")}
        </Button>
      </div>
      <ConfirmDialog
        open={confirmDisconnect}
        onOpenChange={setConfirmDisconnect}
        title={t("ib.disconnect")}
        description={t("ib.disconnectConfirm")}
        destructive
        onConfirm={() => void onDisconnect()}
      />
    </div>
  );
}
