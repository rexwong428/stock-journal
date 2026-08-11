import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import type { MarketBreadthRow } from "@/types/db";

export function useMarketBreadth(limit = 40) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["market-breadth", limit],
    enabled: !!user,
    queryFn: async (): Promise<MarketBreadthRow[]> => {
      const { data, error } = await supabase
        .from("market_breadth")
        .select("*")
        .order("trade_date", { ascending: false })
        .limit(limit);
      if (error) throw error;
      return (data ?? []).map((row) => ({ ...row, trade_date: String(row.trade_date).slice(0, 10) })) as MarketBreadthRow[];
    },
  });
}
