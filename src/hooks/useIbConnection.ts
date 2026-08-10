import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import type { IbConnection } from "@/types/db";
import type { TranslationKey } from "@/i18n/translations";

// flex_token_encrypted is column-revoked for clients — select('*') would 403.
const CONNECTION_COLUMNS = "id, user_id, account_id, flex_query_id, status, last_synced_at, last_error, created_at, updated_at";

export class IbSyncError extends Error {
  code: string | null;
  constructor(message: string, code: string | null) {
    super(message);
    this.code = code;
  }
}

/** Map the edge function's machine codes to translatable messages. */
export function ibErrorKey(error: unknown): TranslationKey | null {
  const code = error instanceof IbSyncError ? error.code : null;
  switch (code) {
    case "statement_not_ready":
      return "ib.errNotReady";
    case "sync_in_progress":
      return "ib.errSyncInProgress";
    case "ib_rejected":
      return "ib.errRejected";
    case "ib_request_failed":
      return "ib.errUnreachable";
    default:
      return null;
  }
}

export function useIbConnections() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["ib-connections", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<IbConnection[]> => {
      const { data, error } = await supabase.from("ib_connections").select(CONNECTION_COLUMNS);
      if (error) throw error;
      return (data ?? []) as unknown as IbConnection[];
    },
  });
}

async function invokeIbSync(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("ib-flex-sync", { body });
  if (error) {
    // Edge function errors carry the useful message + machine code in the body.
    let message = error.message;
    let code: string | null = null;
    try {
      const ctx = (error as { context?: Response }).context;
      if (ctx) {
        const parsed = await ctx.json();
        if (parsed?.error) message = parsed.error;
        if (parsed?.code) code = parsed.code;
      }
    } catch {
      // keep original message
    }
    throw new IbSyncError(message, code);
  }
  return data as { imported?: number; trades?: number };
}

function useIbMutation(action: "connect" | "sync" | "disconnect") {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { accountId: string; token?: string; queryId?: string }) =>
      invokeIbSync({ action, ...input }),
    // onSettled, not onSuccess: on failure the edge function has just written
    // status='error' + last_error server-side — refetch so the UI shows it.
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["ib-connections"] });
      queryClient.invalidateQueries({ queryKey: ["trades"] });
    },
  });
}

export function useIbConnect() {
  return useIbMutation("connect");
}

export function useIbSync() {
  return useIbMutation("sync");
}

export function useIbDisconnect() {
  return useIbMutation("disconnect");
}
