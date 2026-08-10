// ib-flex-sync: connect / sync / disconnect an IBKR account via the Flex Web
// Service. The flex token is AES-GCM-encrypted at rest; all table writes go
// through the service-role client after verifying account ownership.

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { buildTrades, parseFlexResponse, type FlexExecution } from "../_shared/ibflex.ts";
import { decryptToken, encryptToken } from "../_shared/crypto.ts";

const SEND_REQUEST_URL = "https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService/SendRequest";
const GET_STATEMENT_URL = "https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService/GetStatement";
const USER_AGENT = "StockJournal/0.1";
const PAGE_SIZE = 1000; // PostgREST hard-caps un-ranged reads at 1000 rows
const SYNC_LOCK_STALE_MS = 5 * 60_000;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

/** Error with a stable machine code the client can translate. */
class SyncError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

/** Strip query-string tokens and internals from anything user-visible. */
function sanitizeMessage(e: unknown): string {
  let message = e instanceof Error ? e.message : String(e);
  message = message.replace(/([?&][tq]=)[^&\s)"']+/gi, "$1***");
  if (/duplicate key|violates|constraint|column|relation/i.test(message)) {
    message = "Database write failed";
  }
  return message.slice(0, 300);
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function flexFetch(url: string): Promise<string> {
  let resp: Response;
  try {
    resp = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
  } catch {
    // Never propagate raw fetch errors: Deno embeds the full URL (token incl.).
    throw new SyncError("ib_request_failed", "Could not reach the IB Flex Web Service");
  }
  return await resp.text();
}

async function fetchStatementXml(token: string, queryId: string): Promise<string> {
  const sendXml = await flexFetch(
    `${SEND_REQUEST_URL}?t=${encodeURIComponent(token)}&q=${encodeURIComponent(queryId)}&v=3`,
  );
  const sendParsed = parseFlexResponse(sendXml);
  if (sendParsed.status !== "success" || !sendParsed.referenceCode) {
    throw new SyncError("ib_rejected", sendParsed.errorMessage ?? "IB rejected the Flex request");
  }

  const statementBase = sendParsed.url || GET_STATEMENT_URL;
  for (let attempt = 0; attempt < 6; attempt++) {
    if (attempt > 0) await sleep(3000);
    const xml = await flexFetch(
      `${statementBase}?q=${encodeURIComponent(sendParsed.referenceCode)}&t=${encodeURIComponent(token)}&v=3`,
    );
    const parsed = parseFlexResponse(xml);
    if (parsed.status === "pending") continue;
    if (parsed.status === "error") {
      throw new SyncError("ib_rejected", parsed.errorMessage ?? "IB rejected the statement request");
    }
    return xml;
  }
  throw new SyncError("statement_not_ready", "Flex statement not ready after several attempts — try again in a minute");
}

async function readAllPages<T>(
  query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await query(from, from + PAGE_SIZE - 1);
    if (error) throw new SyncError("db_error", error.message);
    const page = data ?? [];
    all.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  return all;
}

interface ConnRow {
  id: string;
  user_id: string;
  account_id: string;
  flex_token_encrypted: string;
  flex_query_id: string;
}

/**
 * Serialize syncs per connection: flip status to 'syncing' only if it is not
 * already syncing (or the previous lock is stale). Returns false when another
 * sync holds a fresh lock.
 */
async function acquireSyncLock(service: SupabaseClient, connId: string): Promise<boolean> {
  const { data, error } = await service
    .from("ib_connections")
    .update({ status: "syncing" })
    .eq("id", connId)
    .neq("status", "syncing")
    .select("id");
  if (error) throw new SyncError("db_error", error.message);
  if (data && data.length > 0) return true;

  const { data: row } = await service
    .from("ib_connections")
    .select("status, updated_at")
    .eq("id", connId)
    .single();
  if (row?.status === "syncing" && Date.now() - new Date(row.updated_at).getTime() > SYNC_LOCK_STALE_MS) {
    await service.from("ib_connections").update({ last_error: "previous sync timed out" }).eq("id", connId);
    return true;
  }
  return false;
}

async function processStatement(service: SupabaseClient, conn: ConnRow, xml: string) {
  const parsed = parseFlexResponse(xml);
  if (parsed.status !== "success") {
    throw new SyncError("parse_failed", parsed.errorMessage ?? "Failed to parse Flex statement");
  }

  // Upsert executions (idempotent on account_id + broker_exec_id).
  const rows = parsed.executions.map((e: FlexExecution) => ({
    user_id: conn.user_id,
    account_id: conn.account_id,
    source: "ib_flex",
    broker_exec_id: e.execId,
    order_id: e.orderId,
    symbol: e.symbol,
    asset_class: e.assetClass,
    currency: e.currency,
    side: e.side,
    quantity: e.quantity,
    price: e.price,
    commission: e.commission,
    multiplier: e.multiplier,
    open_close: e.openClose,
    executed_at: e.executedAt,
  }));
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await service
      .from("executions")
      .upsert(rows.slice(i, i + 500), { onConflict: "account_id,broker_exec_id", ignoreDuplicates: true });
    if (error) throw new SyncError("db_error", error.message);
  }

  // Rebuild trades from ALL stored executions for this account (paginated —
  // accounts exceed 1000 fills quickly and a truncated read would corrupt the
  // rebuild AND the stale-trade cleanup below).
  const allExecs = await readAllPages<Record<string, unknown>>((from, to) =>
    service
      .from("executions")
      .select("broker_exec_id, order_id, symbol, asset_class, currency, side, quantity, price, commission, multiplier, open_close, executed_at")
      .eq("account_id", conn.account_id)
      .order("executed_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to),
  );

  let orphanExits = 0;
  const built = buildTrades(
    allExecs.map((e) => ({
      execId: e.broker_exec_id as string,
      tradeId: null,
      orderId: e.order_id as string | null,
      symbol: e.symbol as string,
      assetClass: e.asset_class as string,
      currency: e.currency as string,
      side: e.side as "BUY" | "SELL",
      quantity: Number(e.quantity),
      price: Number(e.price),
      commission: Number(e.commission),
      multiplier: Number(e.multiplier),
      openClose: (e.open_close as string | null) ?? null,
      executedAt: e.executed_at as string,
    })),
    { onOrphanExit: () => (orphanExits += 1) },
  );

  // Upsert on (account_id, import_key): quantitative columns only, so user
  // journal fields (strategy, stops, notes…) survive re-syncs.
  const tradeRows = built.map((t) => ({
    user_id: conn.user_id,
    account_id: conn.account_id,
    source: "ib_flex",
    import_key: t.importKey,
    symbol: t.symbol,
    asset_class: "stock",
    multiplier: t.multiplier,
    direction: t.direction,
    status: t.status,
    currency: t.currency,
    entry_date: t.entryDate,
    entry_price: t.entryPrice,
    quantity: t.quantity,
    exit_date: t.exitDate,
    exit_price: t.exitPrice,
    commission: t.commission,
    pnl: t.pnl,
  }));
  for (let i = 0; i < tradeRows.length; i += 500) {
    const { error } = await service
      .from("trades")
      .upsert(tradeRows.slice(i, i + 500), { onConflict: "account_id,import_key" });
    if (error) throw new SyncError("db_error", error.message);
  }

  // Handle synced trades whose round trip no longer exists (regrouping after
  // earlier history arrives). Rows carrying user journal content become
  // manual trades instead of being destroyed; empty rows are deleted.
  const keys = new Set(built.map((t) => t.importKey));
  const existing = await readAllPages<{
    id: string;
    import_key: string | null;
    strategy: string | null;
    sector: string | null;
    notes: string | null;
    initial_stop: number | null;
    initial_target: number | null;
    trailing_stop: number | null;
  }>((from, to) =>
    service
      .from("trades")
      .select("id, import_key, strategy, sector, notes, initial_stop, initial_target, trailing_stop")
      .eq("account_id", conn.account_id)
      .eq("source", "ib_flex")
      .order("id", { ascending: true })
      .range(from, to),
  );
  const stale = existing.filter((t) => t.import_key && !keys.has(t.import_key));
  const hasJournalContent = (t: (typeof stale)[number]) =>
    t.strategy !== null || t.sector !== null || t.notes !== null || t.initial_stop !== null ||
    t.initial_target !== null || t.trailing_stop !== null;

  const toPreserve = stale.filter(hasJournalContent).map((t) => t.id);
  const toDelete = stale.filter((t) => !hasJournalContent(t)).map((t) => t.id);
  let regroupedToManual = 0;
  for (let i = 0; i < toPreserve.length; i += 200) {
    const { error } = await service
      .from("trades")
      .update({ source: "manual", import_key: null })
      .in("id", toPreserve.slice(i, i + 200));
    if (error) throw new SyncError("db_error", error.message);
    regroupedToManual += Math.min(200, toPreserve.length - i);
  }
  for (let i = 0; i < toDelete.length; i += 200) {
    const { error } = await service.from("trades").delete().in("id", toDelete.slice(i, i + 200));
    if (error) throw new SyncError("db_error", error.message);
  }

  await service
    .from("ib_connections")
    .update({ status: "active", last_synced_at: new Date().toISOString(), last_error: null })
    .eq("id", conn.id);

  return {
    imported: rows.length,
    trades: built.length,
    skippedNonStock: parsed.skippedNonStock,
    skippedZeroQty: parsed.skippedZeroQty,
    orphanExits,
    regroupedToManual,
  };
}

async function markError(service: SupabaseClient, connId: string, e: unknown) {
  await service
    .from("ib_connections")
    .update({ status: "error", last_error: sanitizeMessage(e) })
    .eq("id", connId);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const encryptionKey = Deno.env.get("FLEX_TOKEN_ENCRYPTION_KEY");
    if (!encryptionKey) return json({ error: "FLEX_TOKEN_ENCRYPTION_KEY not configured", code: "config" }, 500);

    const authHeader = req.headers.get("Authorization") ?? "";
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
    } = await userClient.auth.getUser();
    if (!user) return json({ error: "Unauthorized", code: "auth" }, 401);

    const service = createClient(supabaseUrl, serviceKey);
    const body = await req.json().catch(() => ({}));
    const action = body.action as string;
    const accountId = body.accountId as string;
    if (!action || !accountId) return json({ error: "action and accountId are required", code: "bad_request" }, 400);

    // Ownership check.
    const { data: account } = await service
      .from("trading_accounts")
      .select("id, user_id")
      .eq("id", accountId)
      .single();
    if (!account || account.user_id !== user.id) return json({ error: "Account not found", code: "not_found" }, 404);

    if (action === "connect") {
      const token = (body.token as string | undefined)?.trim();
      const queryId = (body.queryId as string | undefined)?.trim();
      if (!token || !queryId) return json({ error: "token and queryId are required", code: "bad_request" }, 400);

      // Validate the new credentials BEFORE overwriting any stored token, so a
      // typo during rotation can't destroy a working connection.
      const xml = await fetchStatementXml(token, queryId);

      const encrypted = await encryptToken(token, encryptionKey);
      const { data: conn, error } = await service
        .from("ib_connections")
        .upsert(
          {
            user_id: user.id,
            account_id: accountId,
            flex_token_encrypted: encrypted,
            flex_query_id: queryId,
            status: "syncing",
            last_error: null,
          },
          { onConflict: "account_id" },
        )
        .select()
        .single();
      if (error || !conn) return json({ error: sanitizeMessage(error?.message ?? "connect failed"), code: "db_error" }, 500);

      try {
        const result = await processStatement(service, conn, xml);
        return json(result);
      } catch (e) {
        await markError(service, conn.id, e);
        throw e;
      }
    }

    if (action === "sync") {
      const { data: conn } = await service
        .from("ib_connections")
        .select("id, user_id, account_id, flex_token_encrypted, flex_query_id")
        .eq("account_id", accountId)
        .single();
      if (!conn) return json({ error: "No IB connection for this account", code: "not_found" }, 404);
      if (!(await acquireSyncLock(service, conn.id))) {
        return json({ error: "Sync already in progress", code: "sync_in_progress" }, 409);
      }
      try {
        const token = await decryptToken(conn.flex_token_encrypted, encryptionKey);
        const xml = await fetchStatementXml(token, conn.flex_query_id);
        const result = await processStatement(service, conn, xml);
        return json(result);
      } catch (e) {
        await markError(service, conn.id, e);
        throw e;
      }
    }

    if (action === "disconnect") {
      const { error } = await service.from("ib_connections").delete().eq("account_id", accountId);
      if (error) return json({ error: sanitizeMessage(error.message), code: "db_error" }, 500);
      return json({ ok: true });
    }

    return json({ error: `Unknown action: ${action}`, code: "bad_request" }, 400);
  } catch (e) {
    console.error("ib-flex-sync error:", e);
    return json(
      { error: sanitizeMessage(e), code: e instanceof SyncError ? e.code : "internal" },
      500,
    );
  }
});
