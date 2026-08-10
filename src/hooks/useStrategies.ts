import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import type { Strategy } from "@/types/db";

export function useStrategies() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["strategies", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<Strategy[]> => {
      const { data, error } = await supabase
        .from("strategies")
        .select("*")
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as Strategy[];
    },
  });
}

export function useCreateStrategy() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { name: string; color: string }) => {
      if (!user) throw new Error("not signed in");
      const { error } = await supabase
        .from("strategies")
        .insert({ user_id: user.id, name: input.name, color: input.color });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["strategies"] }),
  });
}

/** Ensure a strategy row exists for a name (used when the trade form mints a
 *  new strategy inline). Ignores duplicates. */
export function useEnsureStrategy() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (name: string) => {
      if (!user || !name.trim()) return;
      const { error } = await supabase
        .from("strategies")
        .upsert({ user_id: user.id, name: name.trim() }, { onConflict: "user_id,name", ignoreDuplicates: true });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["strategies"] }),
  });
}

export function useUpdateStrategy() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      id: string;
      previousName: string;
      values: { name?: string; color?: string; notes?: string | null };
    }) => {
      if (!user) throw new Error("not signed in");
      const { error } = await supabase.from("strategies").update(input.values).eq("id", input.id);
      if (error) throw error;
      // Trades reference strategies by name — cascade renames so history follows.
      if (input.values.name && input.values.name !== input.previousName) {
        const { error: cascadeError } = await supabase
          .from("trades")
          .update({ strategy: input.values.name })
          .eq("strategy", input.previousName);
        if (cascadeError) throw cascadeError;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["strategies"] });
      queryClient.invalidateQueries({ queryKey: ["trades"] });
    },
  });
}

export function useDeleteStrategy() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("strategies").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["strategies"] }),
  });
}
