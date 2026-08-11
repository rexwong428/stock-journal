import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TradesTable } from "@/components/TradesTable";
import { TradeFormDialog } from "@/components/TradeFormDialog";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAccounts } from "@/hooks/useAccounts";
import { useSymbolPrices } from "@/hooks/usePrices";
import { useProfile } from "@/hooks/useProfile";
import { useTrades } from "@/hooks/useTrades";
import { computeAccountOverview } from "@/services/stats";
import type { Trade } from "@/types/db";

type Filter = "all" | "open" | "closed";

const ACCOUNT_FILTER_KEY = "stock-journal-dashboard-account";

export default function Trades() {
  const { t } = useLanguage();
  const { data: allTrades = [], isLoading } = useTrades();
  const { data: profile } = useProfile();
  const { data: accounts = [] } = useAccounts();
  const { data: prices } = useSymbolPrices();

  // Shared with the dashboard: pick an account there and this page follows.
  const [accountId, setAccountId] = useState<string>(() => localStorage.getItem(ACCOUNT_FILTER_KEY) ?? "all");
  const selectAccount = (id: string) => {
    setAccountId(id);
    localStorage.setItem(ACCOUNT_FILTER_KEY, id);
  };
  const selectedAccount = accounts.find((a) => a.id === accountId) ?? null;
  const effectiveAccountId = accountId !== "all" && accounts.length > 0 && !selectedAccount ? "all" : accountId;
  const trades = useMemo(
    () => (effectiveAccountId === "all" ? allTrades : allTrades.filter((tr) => tr.account_id === effectiveAccountId)),
    [allTrades, effectiveAccountId],
  );

  // NAV (denominator for 風險 %) follows the same scope as the filter.
  const accountsCapital = accounts.reduce((acc, a) => acc + (a.starting_capital ?? 0), 0);
  const capital =
    selectedAccount?.starting_capital ??
    profile?.capital ??
    (accountsCapital > 0 ? accountsCapital : null);
  const nav =
    capital && capital > 0
      ? computeAccountOverview(trades, capital, profile?.risk_pct ?? 3, new Date().getFullYear(), prices).navMarket
      : null;
  // Default tab: open positions when any exist, otherwise everything.
  // A manual tab choice (non-null) always wins.
  const [filter, setFilter] = useState<Filter | null>(null);
  const hasOpen = useMemo(() => trades.some((tr) => tr.status === "open"), [trades]);
  const effectiveFilter: Filter = filter ?? (hasOpen ? "open" : "all");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Trade | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toUpperCase();
    return trades.filter((trade) => {
      if (effectiveFilter !== "all" && trade.status !== effectiveFilter) return false;
      if (q && !trade.symbol.toUpperCase().includes(q)) return false;
      return true;
    });
  }, [trades, effectiveFilter, search]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-bold">{t("trades.title")}</h1>
          {accounts.length > 0 && (
            <Select value={effectiveAccountId} onValueChange={selectAccount}>
              <SelectTrigger className="h-9 w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("dash.allAccounts")}</SelectItem>
                {accounts.map((account) => (
                  <SelectItem key={account.id} value={account.id}>
                    {account.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
        <Button
          size="sm"
          onClick={() => {
            setEditing(null);
            setFormOpen(true);
          }}
        >
          <Plus className="h-4 w-4" />
          {t("trades.add")}
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Tabs value={effectiveFilter} onValueChange={(v) => setFilter(v as Filter)}>
          <TabsList>
            <TabsTrigger value="all">{t("trades.all")}</TabsTrigger>
            <TabsTrigger value="open">{t("trades.open")}</TabsTrigger>
            <TabsTrigger value="closed">{t("trades.closed")}</TabsTrigger>
          </TabsList>
        </Tabs>
        <Input
          placeholder={t("trades.search")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="h-9 w-48"
        />
      </div>

      <Card>
        <CardContent className="p-0 sm:p-2">
          {isLoading ? (
            <div className="space-y-2 p-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-10" />
              ))}
            </div>
          ) : (
            <TradesTable
              trades={filtered}
              variant="full"
              nav={nav}
              emptyText={t("trades.empty")}
              onRowClick={(trade) => {
                setEditing(trade);
                setFormOpen(true);
              }}
            />
          )}
        </CardContent>
      </Card>

      <TradeFormDialog open={formOpen} onOpenChange={setFormOpen} trade={editing} />
    </div>
  );
}
