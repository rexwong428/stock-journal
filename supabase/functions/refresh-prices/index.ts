// refresh-prices: fetch EOD/latest quotes from Finnhub for every symbol held
// in an open stock/ETF position, cache them in symbol_prices, then write
// today's mark-to-market NAV snapshot for every user with capital set.
// Invoked by the dashboard's refresh button (user JWT) or pg_cron (service key).

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { callerUser, isAnalyst, isServiceRole } from "../_shared/callerAuth.ts";

const FINNHUB_QUOTE_URL = "https://finnhub.io/api/v1/quote";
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
const round2 = (n: number) => Math.round(n * 100) / 100;

interface TradeRow {
  user_id: string;
  account_id: string | null;
  symbol: string;
  asset_class: string;
  multiplier: number;
  option_expiry: string | null;
  option_strike: number | null;
  option_right: string | null;
  exit_legs: Array<{ qty: number }> | null;
  direction: "long" | "short";
  status: "open" | "closed";
  entry_price: number;
  quantity: number;
  pnl: number | null;
}

async function readAll<T>(query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const all: T[] = [];
  const page = 1000;
  for (let from = 0; ; from += page) {
    const { data, error } = await query(from, from + page - 1);
    if (error) throw new Error(error.message);
    all.push(...(data ?? []));
    if ((data ?? []).length < page) break;
  }
  return all;
}

const dayMs = 86_400_000;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** OCC contract id, e.g. NVDA260522C00250000. Twin of src/lib/quotes.ts —
 *  keep the formats identical. */
function occOptionId(underlying: string, expiry: string, strike: number, right: "C" | "P"): string {
  const yymmdd = expiry.slice(2, 4) + expiry.slice(5, 7) + expiry.slice(8, 10);
  const strikeStr = String(Math.round(strike * 1000)).padStart(8, "0");
  return `${underlying.toUpperCase()}${yymmdd}${right}${strikeStr}`;
}

/** symbol_prices key that may price a trade: ticker for stock/ETF, OCC id for
 *  options with full contract fields, null otherwise (carried at cost). */
function quoteKeyOf(t: TradeRow): string | null {
  if (t.asset_class === "stock" || t.asset_class === "etf") return t.symbol;
  if (t.asset_class === "option" && t.option_expiry && t.option_strike && t.option_right) {
    return occOptionId(t.symbol, String(t.option_expiry).slice(0, 10), Number(t.option_strike), t.option_right as "C" | "P");
  }
  return null;
}

/** Historical daily closes, date → close.
 *  Primary: Alpha Vantage TIME_SERIES_DAILY (free key, 25 calls/day — one
 *  call returns months of history). Fallback: Finnhub /stock/candle, which
 *  is premium-gated on free keys and usually 403s. */
async function fetchDailyCloses(
  symbol: string,
  fromIso: string,
  finnhubKey: string,
  alphaVantageKey: string | undefined,
): Promise<Map<string, number> | { error: string }> {
  if (alphaVantageKey) {
    // outputsize=compact (the default): last ~100 trading days — the free
    // tier's limit since AV premium-gated outputsize=full. Backfill therefore
    // reaches ~4-5 months back, which covers any recently opened position.
    const resp = await fetch(
      `https://www.alphavantage.co/query?function=TIME_SERIES_DAILY&symbol=${encodeURIComponent(symbol)}&apikey=${encodeURIComponent(alphaVantageKey)}`,
    );
    if (!resp.ok) return { error: `alphavantage HTTP ${resp.status}` };
    const data = await resp.json();
    const series = data?.["Time Series (Daily)"];
    if (series && typeof series === "object") {
      const map = new Map<string, number>();
      for (const [date, values] of Object.entries(series as Record<string, Record<string, string>>)) {
        if (date >= fromIso) map.set(date, Number(values["4. close"]));
      }
      if (map.size > 0) return map;
    }
    return { error: data?.Information ?? data?.Note ?? data?.["Error Message"] ?? "alphavantage: no data" };
  }

  const from = Math.floor(Date.UTC(
    Number(fromIso.slice(0, 4)),
    Number(fromIso.slice(5, 7)) - 1,
    Number(fromIso.slice(8, 10)),
  ) / 1000);
  const to = Math.floor(Date.now() / 1000);
  const resp = await fetch(
    `https://finnhub.io/api/v1/stock/candle?symbol=${encodeURIComponent(symbol)}&resolution=D&from=${from}&to=${to}&token=${encodeURIComponent(finnhubKey)}`,
  );
  if (!resp.ok) return { error: `HTTP ${resp.status}` };
  const data = await resp.json();
  if (data?.s !== "ok" || !Array.isArray(data.c) || !Array.isArray(data.t)) {
    return { error: data?.s ?? "no data" };
  }
  const map = new Map<string, number>();
  for (let i = 0; i < data.t.length; i++) {
    map.set(isoDay(Number(data.t[i]) * 1000), Number(data.c[i]));
  }
  return map;
}

/** Rebuild historical mark-to-market NAV snapshots (up to yesterday) from
 *  daily closes: positions open on each past day valued at that day's close
 *  (carry-forward over non-trading days), unpriced positions at cost. */
async function backfillSnapshots(service: SupabaseClient, trades: TradeRow[], finnhubKey: string) {
  const quotable = [...new Set(
    trades.filter((t) => t.asset_class === "stock" || t.asset_class === "etf").map((t) => t.symbol),
  )];
  const firstEntry = trades.reduce(
    (min, t) => ((t as unknown as { entry_date: string }).entry_date < min ? (t as unknown as { entry_date: string }).entry_date : min),
    isoDay(Date.now()),
  );

  const alphaVantageKey = Deno.env.get("ALPHAVANTAGE_API_KEY");
  const closes = new Map<string, Map<string, number>>();
  const candleErrors: Record<string, string> = {};
  for (const symbol of quotable) {
    const result = await fetchDailyCloses(symbol, firstEntry, finnhubKey, alphaVantageKey);
    if (result instanceof Map) closes.set(symbol, result);
    else candleErrors[symbol] = result.error;
    // Alpha Vantage free tier is comfortable at ~4 calls/min.
    await sleep(alphaVantageKey ? 15_000 : 1100);
  }
  if (closes.size === 0) {
    return { backfilled: 0, candleErrors, note: "no historical candles available" };
  }

  const { data: profiles } = await service.from("profiles").select("id, capital");
  const today = isoDay(Date.now());
  let backfilled = 0;

  for (const profile of profiles ?? []) {
    const capital = Number(profile.capital);
    if (!Number.isFinite(capital) || capital <= 0) continue;
    const userTrades = trades.filter((t) => t.user_id === profile.id) as Array<
      TradeRow & { entry_date: string; exit_date: string | null }
    >;
    if (userTrades.length === 0) continue;

    const start = userTrades.reduce((min, t) => (t.entry_date < min ? t.entry_date : min), today);
    const lastClose = new Map<string, number>();
    const rows: Record<string, unknown>[] = [];

    for (
      let cursor = Date.UTC(Number(start.slice(0, 4)), Number(start.slice(5, 7)) - 1, Number(start.slice(8, 10))) - dayMs;
      isoDay(cursor) < today;
      cursor += dayMs
    ) {
      const day = isoDay(cursor);
      for (const [symbol, map] of closes) {
        const close = map.get(day);
        if (close !== undefined) lastClose.set(symbol, close);
      }

      const closedByDay = userTrades.filter((t) => t.status === "closed" && t.pnl !== null && t.exit_date && t.exit_date <= day);
      const realizedCum = closedByDay.reduce((acc, t) => acc + Number(t.pnl), 0);
      const openOnDay = userTrades.filter(
        (t) => t.entry_date <= day && (t.status === "open" || (t.exit_date !== null && t.exit_date > day)),
      );

      let openLongCost = 0;
      let shortProceeds = 0;
      let equity = 0;
      let unrealized = 0;
      for (const t of openOnDay) {
        const mult = Number(t.multiplier) || 1;
        const cost = Number(t.entry_price) * Number(t.quantity) * mult;
        const dir = t.direction === "long" ? 1 : -1;
        if (dir === 1) openLongCost += cost;
        else shortProceeds += cost;
        const priceQuotable = t.asset_class === "stock" || t.asset_class === "etf";
        const price = priceQuotable ? lastClose.get(t.symbol) : undefined;
        const value = price !== undefined ? price * Number(t.quantity) * mult : cost;
        equity += dir * value;
        if (price !== undefined) unrealized += dir * (value - cost);
      }
      const cash = capital + realizedCum - openLongCost + shortProceeds;
      rows.push({
        user_id: profile.id,
        snapshot_date: day,
        nav: round2(cash + equity),
        cash: round2(cash),
        equity_market: round2(equity),
        unrealized: round2(unrealized),
        realized_cum: round2(realizedCum),
      });
    }

    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await service.from("nav_snapshots").upsert(rows.slice(i, i + 500));
      if (error) throw new Error(error.message);
    }
    backfilled += rows.length;
  }

  return { backfilled, candleErrors };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const finnhubKey = Deno.env.get("FINNHUB_API_KEY");
    if (!finnhubKey) return json({ error: "FINNHUB_API_KEY not configured", code: "config" }, 500);

    const service: SupabaseClient = createClient(supabaseUrl, serviceKey);

    const body = await req.json().catch(() => ({}));

    // verify_jwt is satisfied by the public anon key, so it proves nothing
    // about the caller. The cron presents the service key; the dashboard's
    // 更新報價 button presents a user JWT. backfill and probe-options are
    // admin/diagnostic — they rewrite history and spend third-party quota —
    // so they additionally require an analyst.
    if (!isServiceRole(req)) {
      const user = await callerUser(req);
      if (!user) return json({ error: "Unauthorized", code: "auth" }, 401);
      const adminAction = body?.action === "backfill" || body?.action === "probe-options";
      if (adminAction && !(await isAnalyst(service, user.id))) {
        return json({ error: "Forbidden", code: "forbidden" }, 403);
      }
    }

    if (body?.action === "probe-options") {
      // Diagnostic: does the free Alpha Vantage tier serve HISTORICAL_OPTIONS?
      const avKey = Deno.env.get("ALPHAVANTAGE_API_KEY");
      if (!avKey) return json({ error: "no AV key", code: "config" }, 500);
      const resp = await fetch(
        `https://www.alphavantage.co/query?function=HISTORICAL_OPTIONS&symbol=NVDA&apikey=${encodeURIComponent(avKey)}`,
      );
      const data = await resp.json();
      return json({
        status: resp.status,
        keys: Object.keys(data ?? {}),
        message: data?.message ?? data?.Information ?? data?.Note ?? null,
        count: Array.isArray(data?.data) ? data.data.length : 0,
        sample: Array.isArray(data?.data) ? data.data.slice(0, 2) : null,
      });
    }
    if (body?.action === "backfill") {
      const allTrades = await readAll<TradeRow>((from, to) =>
        service
          .from("trades")
          .select("user_id, account_id, symbol, asset_class, multiplier, option_expiry, option_strike, option_right, direction, status, entry_price, quantity, pnl, entry_date, exit_date")
          .order("id", { ascending: true })
          .range(from, to),
      );
      const result = await backfillSnapshots(service, allTrades, finnhubKey);
      return json(result);
    }

    // All trades (invite-only app — small). Quotes only for stock/ETF opens.
    const trades = await readAll<TradeRow>((from, to) =>
      service
        .from("trades")
        .select("user_id, account_id, symbol, asset_class, multiplier, option_expiry, option_strike, option_right, direction, status, entry_price, quantity, pnl, exit_legs")
        .order("id", { ascending: true })
        .range(from, to),
    );

    const openQuotable = [...new Set(
      trades
        .filter((t) => t.status === "open" && (t.asset_class === "stock" || t.asset_class === "etf"))
        .map((t) => t.symbol),
    )];

    let refreshed = 0;
    const failed: string[] = [];
    for (const symbol of openQuotable) {
      try {
        const resp = await fetch(
          `${FINNHUB_QUOTE_URL}?symbol=${encodeURIComponent(symbol)}&token=${encodeURIComponent(finnhubKey)}`,
        );
        if (resp.status === 429) {
          await sleep(2000);
          failed.push(symbol);
          continue;
        }
        const quote = await resp.json();
        // c = current/last price, pc = previous close. c === 0 → unknown symbol.
        const price = Number(quote?.c) > 0 ? Number(quote.c) : Number(quote?.pc) > 0 ? Number(quote.pc) : null;
        if (price === null) {
          failed.push(symbol);
          continue;
        }
        const { error } = await service.from("symbol_prices").upsert({
          symbol,
          price,
          price_date: new Date().toISOString().slice(0, 10),
          source: "finnhub",
          updated_at: new Date().toISOString(),
        });
        if (error) throw new Error(error.message);
        refreshed += 1;
        await sleep(1100); // stay under Finnhub's free 60/min
      } catch {
        failed.push(symbol);
      }
    }

    // Open option positions: mark via CBOE's free delayed chain, keyed by OCC
    // contract id (one chain fetch per underlying).
    const openOptions = trades.filter(
      (t) =>
        t.status === "open" && t.asset_class === "option" &&
        t.option_expiry && t.option_strike && t.option_right,
    );
    const optionsByUnderlying = new Map<string, typeof openOptions>();
    for (const t of openOptions) {
      const list = optionsByUnderlying.get(t.symbol) ?? [];
      list.push(t);
      optionsByUnderlying.set(t.symbol, list);
    }
    let optionsRefreshed = 0;
    for (const [underlying, list] of optionsByUnderlying) {
      try {
        const resp = await fetch(
          `https://cdn.cboe.com/api/global/delayed_quotes/options/${encodeURIComponent(underlying.toUpperCase())}.json`,
        );
        if (!resp.ok) {
          failed.push(`${underlying} (options HTTP ${resp.status})`);
          continue;
        }
        const chainData = await resp.json();
        const chain = new Map<string, { bid?: number; ask?: number; last_trade_price?: number }>(
          (chainData?.data?.options ?? []).map((o: { option: string }) => [o.option, o]),
        );
        for (const t of list) {
          const occId = occOptionId(t.symbol, String(t.option_expiry).slice(0, 10), Number(t.option_strike), t.option_right as "C" | "P");
          const contract = chain.get(occId);
          if (!contract) {
            failed.push(occId);
            continue;
          }
          const bid = Number(contract.bid);
          const ask = Number(contract.ask);
          const last = Number(contract.last_trade_price);
          const price = bid > 0 && ask > 0 ? Math.round(((bid + ask) / 2) * 10000) / 10000 : last > 0 ? last : null;
          if (price === null) {
            failed.push(occId);
            continue;
          }
          const { error } = await service.from("symbol_prices").upsert({
            symbol: occId,
            price,
            price_date: new Date().toISOString().slice(0, 10),
            source: "cboe",
            updated_at: new Date().toISOString(),
          });
          if (error) throw new Error(error.message);
          optionsRefreshed += 1;
        }
        await sleep(500);
      } catch {
        failed.push(`${underlying} (options)`);
      }
    }

    // Price lookup for snapshotting (includes previously cached symbols).
    const priceRows = await readAll<{ symbol: string; price: number }>((from, to) =>
      service.from("symbol_prices").select("symbol, price").order("symbol", { ascending: true }).range(from, to),
    );
    const prices = new Map(priceRows.map((p) => [p.symbol, Number(p.price)]));

    const { data: profiles, error: profilesError } = await service
      .from("profiles")
      .select("id, capital");
    if (profilesError) return json({ error: profilesError.message, code: "db_error" }, 500);

    const today = new Date().toISOString().slice(0, 10);
    let snapshots = 0;
    for (const profile of profiles ?? []) {
      const capital = Number(profile.capital);
      if (!Number.isFinite(capital) || capital <= 0) continue;
      const userTrades = trades.filter((t) => t.user_id === profile.id);
      if (userTrades.length === 0) continue;

      // Closed P/L plus the realized portion carried on partially exited
      // open trades.
      const realizedCum =
        userTrades
          .filter((t) => t.status === "closed" && t.pnl !== null)
          .reduce((acc, t) => acc + Number(t.pnl), 0) +
        userTrades
          .filter((t) => t.status === "open")
          .reduce((acc, t) => acc + (t.pnl !== null ? Number(t.pnl) : 0), 0);

      let openLongCost = 0;
      let shortProceeds = 0;
      let equityMarket = 0;
      let unrealized = 0;
      for (const t of userTrades.filter((tr) => tr.status === "open")) {
        const mult = Number(t.multiplier) || 1;
        const exited = (t.exit_legs ?? []).reduce((acc, l) => acc + Number(l.qty), 0);
        const remainingShares = Math.max(0, Number(t.quantity) - exited);
        const cost = Number(t.entry_price) * remainingShares * mult;
        const dir = t.direction === "long" ? 1 : -1;
        if (dir === 1) openLongCost += cost;
        else shortProceeds += cost;
        const key = quoteKeyOf(t);
        const price = key !== null ? prices.get(key) : undefined;
        const marketValue = price !== undefined ? price * remainingShares * mult : cost;
        equityMarket += dir * marketValue;
        if (price !== undefined) unrealized += dir * (marketValue - cost);
      }

      const cash = capital + realizedCum - openLongCost + shortProceeds;
      const nav = cash + equityMarket;
      const { error } = await service.from("nav_snapshots").upsert({
        user_id: profile.id,
        snapshot_date: today,
        nav: round2(nav),
        cash: round2(cash),
        equity_market: round2(equityMarket),
        unrealized: round2(unrealized),
        realized_cum: round2(realizedCum),
      });
      if (error) return json({ error: error.message, code: "db_error" }, 500);
      snapshots += 1;
    }

    return json({ refreshed, optionsRefreshed, failed, snapshots });
  } catch (e) {
    console.error("refresh-prices error:", e);
    return json({ error: e instanceof Error ? e.message : "Internal error", code: "internal" }, 500);
  }
});
