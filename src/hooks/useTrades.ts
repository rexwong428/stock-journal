import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import type { Trade, TradeInsert } from "@/types/db";

export function useTrades() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["trades", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<Trade[]> => {
      const { data, error } = await supabase
        .from("trades")
        .select("*")
        .order("entry_date", { ascending: false })
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Trade[];
    },
  });
}

export function useSaveTrade() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    // Updates may be partial (synced trades only accept journal fields);
    // inserts always receive a full TradeInsert from the form.
    mutationFn: async ({ id, values }: { id?: string; values: TradeInsert | Partial<TradeInsert> }) => {
      if (!user) throw new Error("not signed in");
      if (id) {
        const { error } = await supabase.from("trades").update(values).eq("id", id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("trades").insert({ ...(values as TradeInsert), user_id: user.id });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["trades"] });
    },
  });
}

export function useDeleteTrade() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("trades").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["trades"] });
    },
  });
}
