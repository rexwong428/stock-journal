import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import type { Profile } from "@/types/db";

export function useProfile() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["profile", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<Profile | null> => {
      const { data, error } = await supabase.from("profiles").select("*").maybeSingle();
      if (error) throw error;
      return data as Profile | null;
    },
  });
}

/** Whether the signed-in user may see the 分析 page. `loading` matters: the nav
 *  and the route guard must not flash or bounce before the profile arrives. */
export function useIsAnalyst() {
  const { data, isLoading } = useProfile();
  return { isAnalyst: data?.is_analyst === true, loading: isLoading };
}

export function useUpdateProfile() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (values: Partial<Pick<Profile, "display_name" | "capital" | "risk_pct">>) => {
      if (!user) throw new Error("not signed in");
      const { error } = await supabase.from("profiles").update(values).eq("id", user.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["profile"] });
    },
  });
}
