// ib-flex-sync: connect / sync / disconnect an IBKR account via the Flex Web
// Service. The flex token is AES-GCM-encrypted at rest; all table writes go
// through the service-role client after verifying account ownership.

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { buildTrades, parseFlexResponse, type FlexExecution } from "../_shared/ibflex.ts";
import { decryptToken, encryptToken } from "../_shared/crypto.ts";

const SEND_REQUEST_URL = "https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService/SendRequest";
const GET_STATEMENT_URL = "https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService/GetStatement";
const USER_AGENT = "StockJournal/0.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchStatementXml(token: string, queryId: string): Promise<string> {
  const sendResp = await fetch(`${SEND_REQUEST_URL}?t=${encodeURIComponent(token)}&q=${encodeURIComponent(queryId)}&v=3`, {
    headers: { "User-Agent": USER_AGENT },
  });
  const sendXml = await sendResp.text();
  const sendParsed = parseFlexResponse(sendXml);
  if (sendParsed.status !== "success" || !sendParsed.referenceCode) {
    throw new Error(sendParsed.errorMessage ?? "Flex SendRequest failed");
  }

  const statementBase = sendParsed.url || GET_STATEMENT_URL;
  for (let attempt = 0; attempt < 6; attempt++) {
    if (attempt > 0) await sleep(3000);
    const resp = await fetch(
      `${statementBase}?q=${encodeURIComponent(sendParsed.referenceCode)}&t=${encodeURIComponent(token)}&v=3`,
      { headers: { "User-Agent": USER_AGENT } },
    );
    const xml = await resp.text();
    const parsed = parseFlexResponse(xml);
    if (parsed.status === "pending") continue;
    if (parsed.status === "error") throw new Error(parsed.errorMessage ?? "Flex GetStatement failed");
    return xml;
  }
  throw new Error("Flex statement not ready after several attempts — try again in a minute");
}

async function syncConnection(
  service: SupabaseClient,
  conn: { id: string; user_id: string; account_id: string; flex_token_encrypted: string; flex_query_id: string },
  encryptionKey: string,
): Promise<{ imported: number; trades: number; skippedNonStock: number }> {
  const token = await decryptToken(conn.flex_token_encrypted, encryptionKey);
  const xml = await fetchStatementXml(token, conn.flex_query_id);
  const parsed = parseFlexResponse(xml);
  if (parsed.status !== "success") {
    throw new Error(parsed.errorMessage ?? "Failed to parse Flex statement");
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
    executed_at: e.executedAt,
  }));
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await service
      .from("executions")
      .upsert(rows.slice(i, i + 500), { onConflict: "account_id,broker_exec_id", ignoreDuplicates: true });
    if (error) throw new Error(`executions upsert failed: ${error.message}`);
  }

  // Rebuild trades from ALL stored executions for this account so history
  // accumulated across syncs (365-day statements) stays consistent.
  const { data: allExecs, error: readError } = await service
    .from("executions")
    .select("broker_exec_id, order_id, symbol, asset_class, currency, side, quantity, price, commission, multiplier, executed_at")
    .eq("account_id", conn.account_id)
    .order("executed_at", { ascending: true });
  if (readError) throw new Error(`executions read failed: ${readError.message}`);

  const built = buildTrades(
    (allExecs ?? []).map((e) => ({
      execId: e.broker_exec_id,
      orderId: e.order_id,
      symbol: e.symbol,
      assetClass: e.asset_class,
      currency: e.currency,
      side: e.side as "BUY" | "SELL",
      quantity: Number(e.quantity),
      price: Number(e.price),
      commission: Number(e.commission),
      multiplier: Number(e.multiplier),
      executedAt: e.executed_at,
    })),
  );

  // Upsert on (account_id, import_key): quantitative columns only, so user
  // journal fields (strategy, stops, notes…) survive re-syncs.
  const tradeRows = built.map((t) => ({
    user_id: conn.user_id,
    account_id: conn.account_id,
    source: "ib_flex",
    import_key: t.importKey,
    symbol: t.symbol,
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
    if (error) throw new Error(`trades upsert failed: ${error.message}`);
  }

  // Remove synced trades whose round trips no longer exist (e.g. regrouping).
  const keys = built.map((t) => t.importKey);
  const { data: existing, error: existingError } = await service
    .from("trades")
    .select("id, import_key")
    .eq("account_id", conn.account_id)
    .eq("source", "ib_flex");
  if (existingError) throw new Error(`trades read failed: ${existingError.message}`);
  const stale = (existing ?? []).filter((t) => t.import_key && !keys.includes(t.import_key)).map((t) => t.id);
  if (stale.length > 0) {
    const { error } = await service.from("trades").delete().in("id", stale);
    if (error) throw new Error(`stale trades cleanup failed: ${error.message}`);
  }

  await service
    .from("ib_connections")
    .update({ status: "active", last_synced_at: new Date().toISOString(), last_error: null })
    .eq("id", conn.id);

  return { imported: rows.length, trades: built.length, skippedNonStock: parsed.skippedNonStock };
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
    if (!encryptionKey) return json({ error: "FLEX_TOKEN_ENCRYPTION_KEY not configured" }, 500);

    const authHeader = req.headers.get("Authorization") ?? "";
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
    } = await userClient.auth.getUser();
    if (!user) return json({ error: "Unauthorized" }, 401);

    const service = createClient(supabaseUrl, serviceKey);
    const body = await req.json().catch(() => ({}));
    const action = body.action as string;
    const accountId = body.accountId as string;
    if (!action || !accountId) return json({ error: "action and accountId are required" }, 400);

    // Ownership check.
    const { data: account } = await service
      .from("trading_accounts")
      .select("id, user_id")
      .eq("id", accountId)
      .single();
    if (!account || account.user_id !== user.id) return json({ error: "Account not found" }, 404);

    if (action === "connect") {
      const token = (body.token as string | undefined)?.trim();
      const queryId = (body.queryId as string | undefined)?.trim();
      if (!token || !queryId) return json({ error: "token and queryId are required" }, 400);
      const encrypted = await encryptToken(token, encryptionKey);
      const { data: conn, error } = await service
        .from("ib_connections")
        .upsert(
          {
            user_id: user.id,
            account_id: accountId,
            flex_token_encrypted: encrypted,
            flex_query_id: queryId,
            status: "active",
            last_error: null,
          },
          { onConflict: "account_id" },
        )
        .select()
        .single();
      if (error || !conn) return json({ error: error?.message ?? "connect failed" }, 500);
      const result = await syncConnection(service, conn, encryptionKey).catch(async (e) => {
        await service
          .from("ib_connections")
          .update({ status: "error", last_error: String(e.message ?? e) })
          .eq("id", conn.id);
        throw e;
      });
      return json(result);
    }

    if (action === "sync") {
      const { data: conn } = await service
        .from("ib_connections")
        .select("id, user_id, account_id, flex_token_encrypted, flex_query_id")
        .eq("account_id", accountId)
        .single();
      if (!conn) return json({ error: "No IB connection for this account" }, 404);
      const result = await syncConnection(service, conn, encryptionKey).catch(async (e) => {
        await service
          .from("ib_connections")
          .update({ status: "error", last_error: String(e.message ?? e) })
          .eq("id", conn.id);
        throw e;
      });
      return json(result);
    }

    if (action === "disconnect") {
      const { error } = await service.from("ib_connections").delete().eq("account_id", accountId);
      if (error) return json({ error: error.message }, 500);
      return json({ ok: true });
    }

    return json({ error: `Unknown action: ${action}` }, 400);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "Internal error" }, 500);
  }
});
