import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import type { IbConnection } from "@/types/db";

export function useIbConnections() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["ib-connections", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<IbConnection[]> => {
      const { data, error } = await supabase.from("ib_connections").select("*");
      if (error) throw error;
      return (data ?? []) as IbConnection[];
    },
  });
}

async function invokeIbSync(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("ib-flex-sync", { body });
  if (error) {
    // Edge function errors carry the useful message in the response body.
    let message = error.message;
    try {
      const ctx = (error as { context?: Response }).context;
      if (ctx) {
        const parsed = await ctx.json();
        if (parsed?.error) message = parsed.error;
      }
    } catch {
      // keep original message
    }
    throw new Error(message);
  }
  return data as { imported?: number; trades?: number };
}

export function useIbConnect() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { accountId: string; token: string; queryId: string }) =>
      invokeIbSync({ action: "connect", accountId: input.accountId, token: input.token, queryId: input.queryId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ib-connections"] });
      queryClient.invalidateQueries({ queryKey: ["trades"] });
    },
  });
}

export function useIbSync() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { accountId: string }) => invokeIbSync({ action: "sync", accountId: input.accountId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ib-connections"] });
      queryClient.invalidateQueries({ queryKey: ["trades"] });
    },
  });
}

export function useIbDisconnect() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { accountId: string }) =>
      invokeIbSync({ action: "disconnect", accountId: input.accountId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ib-connections"] });
    },
  });
}
