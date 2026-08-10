// refresh-prices: fetch EOD/latest quotes from Finnhub for every symbol held
// in an open stock/ETF position, cache them in symbol_prices, then write
// today's mark-to-market NAV snapshot for every user with capital set.
// Invoked by the dashboard's refresh button (user JWT) or pg_cron (service key).

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const finnhubKey = Deno.env.get("FINNHUB_API_KEY");
    if (!finnhubKey) return json({ error: "FINNHUB_API_KEY not configured", code: "config" }, 500);

    const service: SupabaseClient = createClient(supabaseUrl, serviceKey);

    // All trades (invite-only app — small). Quotes only for stock/ETF opens.
    const trades = await readAll<TradeRow>((from, to) =>
      service
        .from("trades")
        .select("user_id, account_id, symbol, asset_class, multiplier, direction, status, entry_price, quantity, pnl")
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

      const realizedCum = userTrades
        .filter((t) => t.status === "closed" && t.pnl !== null)
        .reduce((acc, t) => acc + Number(t.pnl), 0);

      let openLongCost = 0;
      let shortProceeds = 0;
      let equityMarket = 0;
      let unrealized = 0;
      for (const t of userTrades.filter((tr) => tr.status === "open")) {
        const mult = Number(t.multiplier) || 1;
        const cost = Number(t.entry_price) * Number(t.quantity) * mult;
        const dir = t.direction === "long" ? 1 : -1;
        if (dir === 1) openLongCost += cost;
        else shortProceeds += cost;
        const price = prices.get(t.symbol);
        const marketValue = price !== undefined ? price * Number(t.quantity) * mult : cost;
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

    return json({ refreshed, failed, snapshots });
  } catch (e) {
    console.error("refresh-prices error:", e);
    return json({ error: e instanceof Error ? e.message : "Internal error", code: "internal" }, 500);
  }
});
