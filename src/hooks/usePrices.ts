import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import type { NavSnapshot } from "@/types/db";

export function useSymbolPrices() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["symbol-prices"],
    enabled: !!user,
    queryFn: async (): Promise<Map<string, number>> => {
      const { data, error } = await supabase.from("symbol_prices").select("symbol, price");
      if (error) throw error;
      return new Map((data ?? []).map((row) => [row.symbol as string, Number(row.price)]));
    },
  });
}

/** When the quote cache was last written (the nightly job's timestamp). */
export function useQuotesUpdatedAt() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["symbol-prices-updated-at"],
    enabled: !!user,
    queryFn: async (): Promise<string | null> => {
      const { data, error } = await supabase
        .from("symbol_prices")
        .select("updated_at")
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data?.updated_at ?? null;
    },
  });
}

export function useNavSnapshots() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["nav-snapshots", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<NavSnapshot[]> => {
      const { data, error } = await supabase
        .from("nav_snapshots")
        .select("*")
        .order("snapshot_date", { ascending: true });
      if (error) throw error;
      return (data ?? []) as NavSnapshot[];
    },
  });
}

export function useRefreshPrices() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke("refresh-prices", { body: {} });
      if (error) {
        let message = error.message;
        try {
          const ctx = (error as { context?: Response }).context;
          if (ctx) {
            const parsed = await ctx.json();
            if (parsed?.error) message = parsed.error;
          }
        } catch {
          // keep original
        }
        throw new Error(message);
      }
      return data as { refreshed: number; failed: string[]; snapshots: number };
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["symbol-prices"] });
      queryClient.invalidateQueries({ queryKey: ["nav-snapshots"] });
    },
  });
}
