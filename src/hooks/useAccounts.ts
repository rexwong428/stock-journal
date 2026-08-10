import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import type { Broker, TradingAccount } from "@/types/db";

export function useAccounts() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["accounts", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<TradingAccount[]> => {
      const { data, error } = await supabase
        .from("trading_accounts")
        .select("*")
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as TradingAccount[];
    },
  });
}

export function useAddAccount() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { name: string; broker: Broker; startingCapital?: number | null }) => {
      if (!user) throw new Error("not signed in");
      const { error } = await supabase.from("trading_accounts").insert({
        user_id: user.id,
        name: input.name,
        broker: input.broker,
        starting_capital: input.startingCapital ?? null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["accounts"] });
    },
  });
}
