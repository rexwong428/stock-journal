// market-breadth: whole-market daily closes from Polygon's grouped-daily
// endpoint → Stockbee-style breadth indicators (分析 page).
//
// Actions:
//   {action:"universe"}          refresh the common-stock ticker set (weekly)
//   {action:"fetch", max?:20}    pull up to `max` missing trading days
//   {action:"compute"}           recompute all breadth rows from stored days
//   {action:"daily"}             cron entry: fetch stragglers + compute
//   {action:"spx", range?}       (re)pull S&P 500 index closes from Yahoo
//   {action:"census", market, type, pages?}  count a Polygon ticker type
//
// Polygon free tier: 5 req/min → every remote call is followed by a 13s sleep.

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { callerUser, isAnalyst, isServiceRole } from "../_shared/callerAuth.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const POLY_GAP_MS = 13_000;
const HORIZON_CALENDAR_DAYS = 220; // ≈150 trading days: quarter lookback + display window

const dayMs = 86_400_000;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

function calendarWeekdays(back: number): string[] {
  const out: string[] = [];
  // After 21:00 UTC the US session has closed — include today so the hourly
  // morning probes can pick the fresh day up as soon as Polygon finalizes it.
  const startOffset = new Date().getUTCHours() >= 21 ? 0 : 1;
  for (let i = startOffset; i <= back; i++) {
    const d = new Date(Date.now() - i * 86_400_000);
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6) out.push(isoDay(d.getTime()));
  }
  return out.reverse();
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

// Worden-style universe: TC2000's ~6.5k "Common Stocks" list = listed US
// common stocks + ADR commons on any tape, including OTC-traded ADRs
// (TCEHY, NSRGY, …). Membership lists every OTC ADR (~2k), but the reported
// 股票總數 counts members with a bar that day, so dormant programs drop out
// naturally and the liquidity filter still guards the indicator math.
const UNIVERSE_SOURCES: Array<{ market: string; type: string }> = [
  { market: "stocks", type: "CS" },
  { market: "stocks", type: "ADRC" },
  { market: "otc", type: "ADRC" },
];

// requireCik: keep only SEC-registered names (cik present) — used for OTC
// ADRs, where that roughly separates sponsored programs from the gray market.
async function pageTickers(
  polyKey: string,
  market: string,
  type: string,
  maxPages: number,
  requireCik = false,
): Promise<string[]> {
  const tickers: string[] = [];
  let url =
    `https://api.polygon.io/v3/reference/tickers?market=${market}&type=${type}&active=true&limit=1000&apiKey=${polyKey}`;
  for (let page = 0; page < maxPages && url; page++) {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`polygon tickers ${market}/${type} HTTP ${resp.status}`);
    const data = await resp.json();
    for (const r of data?.results ?? []) {
      if (r?.ticker && (!requireCik || r?.cik)) tickers.push(r.ticker);
    }
    url = data?.next_url ? `${data.next_url}&apiKey=${polyKey}` : "";
    await sleep(POLY_GAP_MS);
  }
  return tickers;
}

async function refreshUniverse(service: SupabaseClient, polyKey: string) {
  const tickers: string[] = [];
  for (const src of UNIVERSE_SOURCES) {
    tickers.push(...(await pageTickers(polyKey, src.market, src.type, 12)));
  }
  if (tickers.length < 1000) throw new Error(`universe suspiciously small: ${tickers.length}`);
  await service.from("market_universe").delete().neq("ticker", "");
  for (let i = 0; i < tickers.length; i += 1000) {
    const { error } = await service
      .from("market_universe")
      .upsert(tickers.slice(i, i + 1000).map((t) => ({ ticker: t, refreshed_at: new Date().toISOString() })));
    if (error) throw new Error(error.message);
  }
  return tickers.length;
}

// S&P 500 index closes (the sheet's S&P column) — Yahoo's keyless chart API,
// since Polygon's free tier carries no index data. Stored in market_closes
// under '^GSPC': the caret avoids colliding with NYSE:SPX (a real stock), and
// the ticker is absent from market_universe so indicator math never sees it.
async function fetchSpx(service: SupabaseClient, range = "1y"): Promise<number> {
  const resp = await fetch(
    `https://query1.finance.yahoo.com/v8/finance/chart/%5EGSPC?interval=1d&range=${encodeURIComponent(range)}`,
    { headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36" } },
  );
  if (!resp.ok) throw new Error(`yahoo ^GSPC HTTP ${resp.status}`);
  const data = await resp.json();
  const result = data?.chart?.result?.[0];
  const stamps: number[] = result?.timestamp ?? [];
  const closes: Array<number | null> = result?.indicators?.quote?.[0]?.close ?? [];
  const days = await readAll<{ trade_date: string }>((from, to) =>
    service.from("market_daily").select("trade_date").order("trade_date", { ascending: true }).range(from, to),
  );
  const tracked = new Set(days.map((r) => r.trade_date.slice(0, 10)));
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" });
  // Keyed by date (last bar wins): Yahoo can emit two bars for one session,
  // and duplicate keys in a single upsert batch are a Postgres error.
  const byDate = new Map<string, number>();
  for (let i = 0; i < stamps.length; i++) {
    const close = Number(closes[i]);
    if (!(close > 0)) continue;
    const date = fmt.format(new Date(stamps[i] * 1000));
    // Only sessions Polygon has finalized — presence in market_daily is the
    // "day is complete" signal, so a live mid-session Yahoo bar never lands.
    if (tracked.has(date)) byDate.set(date, Math.round(close * 100) / 100);
  }
  const rows = [...byDate].map(([trade_date, close]) => ({ trade_date, ticker: "^GSPC", close }));
  if (rows.length) {
    const { error } = await service.from("market_closes").upsert(rows);
    if (error) throw new Error(error.message);
  }
  return rows.length;
}

async function loadBasketTickers(service: SupabaseClient): Promise<Set<string>> {
  const rows = await readAll<{ ticker: string }>((from, to) =>
    service.from("basket_tickers").select("ticker").order("ticker", { ascending: true }).range(from, to),
  );
  return new Set(rows.map((r) => r.ticker));
}

async function upsertBasketBars(
  service: SupabaseClient,
  basketSet: Set<string>,
  date: string,
  results: Array<{ T?: string; o?: number; h?: number; l?: number; c?: number }>,
) {
  const bars = [];
  for (const bar of results) {
    if (bar?.T && basketSet.has(bar.T) && Number(bar.c) > 0) {
      bars.push({ ticker: bar.T, trade_date: date, o: Number(bar.o), h: Number(bar.h), l: Number(bar.l), c: Number(bar.c) });
    }
  }
  for (let i = 0; i < bars.length; i += 1000) {
    const { error } = await service.from("basket_bars").upsert(bars.slice(i, i + 1000));
    if (error) throw new Error(error.message);
  }
  return bars.length;
}

async function fetchMissingDays(service: SupabaseClient, polyKey: string, max: number) {
  const wanted = calendarWeekdays(HORIZON_CALENDAR_DAYS);
  const existing = await readAll<{ trade_date: string }>((from, to) =>
    service.from("market_daily").select("trade_date").order("trade_date", { ascending: true }).range(from, to),
  );
  const have = new Set(existing.map((r) => r.trade_date.slice(0, 10)));
  const missing = wanted.filter((d) => !have.has(d));

  const basketSet = await loadBasketTickers(service);
  // include_otc pulls OTC tapes too (for the ADR members); keep only tickers
  // we track so the ~10k of unrelated OTC paper never lands in market_daily.
  const universeRows = await readAll<{ ticker: string }>((from, to) =>
    service.from("market_universe").select("ticker").order("ticker", { ascending: true }).range(from, to),
  );
  const keep = new Set(universeRows.map((r) => r.ticker));
  keep.add("SPY");
  for (const t of basketSet) keep.add(t);
  let fetched = 0;
  let notReady = 0;
  for (const date of missing.slice(0, max)) {
    const resp = await fetch(
      `https://api.polygon.io/v2/aggs/grouped/locale/us/market/stocks/${date}?adjusted=true&include_otc=true&apiKey=${polyKey}`,
    );
    if (resp.status === 429) {
      await sleep(POLY_GAP_MS);
      continue;
    }
    if (!resp.ok) throw new Error(`polygon grouped HTTP ${resp.status} for ${date}`);
    const data = await resp.json();
    const closes: Record<string, number> = {};
    const volumes: Record<string, number> = {};
    for (const bar of data?.results ?? []) {
      if (bar?.T && keep.has(bar.T) && Number(bar.c) > 0) {
        closes[bar.T] = Number(bar.c);
        if (Number(bar.v) > 0) volumes[bar.T] = Number(bar.v);
      }
    }
    if (Object.keys(closes).length === 0 && date >= isoDay(Date.now() - dayMs)) {
      // Empty AND fresh: Polygon may simply not have finalized the session
      // yet. Skip without marking, so the next hourly probe retries it.
      notReady += 1;
      await sleep(POLY_GAP_MS);
      continue;
    }
    // Older empty days are genuine holidays — store the empty map so we stop
    // retrying them.
    const { error } = await service.from("market_daily").upsert({ trade_date: date, closes, volumes });
    if (error) throw new Error(error.message);
    await upsertBasketBars(service, basketSet, date, data?.results ?? []);
    fetched += 1;
    await sleep(POLY_GAP_MS);
  }
  return { fetched, notReady, remaining: Math.max(0, missing.length - fetched) };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const service = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    // Every action here writes market data and burns Polygon's 5 req/min free
    // tier, and it all feeds the analyst-only 分析 page. Callers: the cron
    // (service key) or an analyst. Without this the public anon key alone was
    // enough to drive it.
    if (!isServiceRole(req)) {
      const user = await callerUser(req);
      if (!user) return json({ error: "Unauthorized", code: "auth" }, 401);
      if (!(await isAnalyst(service, user.id))) return json({ error: "Forbidden", code: "forbidden" }, 403);
    }

    const polyKey = Deno.env.get("POLYGON_API_KEY");
    if (!polyKey) return json({ error: "POLYGON_API_KEY not configured", code: "config" }, 500);

    const body = await req.json().catch(() => ({}));
    const action = (body?.action as string) ?? "daily";

    if (action === "universe") {
      const count = await refreshUniverse(service, polyKey);
      return json({ universe: count });
    }
    if (action === "census") {
      const market = String(body?.market ?? "stocks");
      const type = String(body?.type ?? "CS");
      const requireCik = Boolean(body?.requireCik);
      const tickers = await pageTickers(polyKey, market, type, Math.min(Number(body?.pages ?? 10), 12), requireCik);
      return json({ market, type, requireCik, count: tickers.length });
    }
    if (action === "refetch") {
      // Re-ingest specific days in place (idempotent upserts, no deletes) —
      // used when universe membership widens, so already-stored days gain
      // bars for the new members and compute can restate their counts.
      const dates: string[] = Array.isArray(body?.dates) ? body.dates.slice(0, 8) : [];
      const basketSet = await loadBasketTickers(service);
      const universeRows = await readAll<{ ticker: string }>((from, to) =>
        service.from("market_universe").select("ticker").order("ticker", { ascending: true }).range(from, to),
      );
      const keep = new Set(universeRows.map((r) => r.ticker));
      keep.add("SPY");
      for (const t of basketSet) keep.add(t);
      const out: Record<string, number> = {};
      for (const date of dates) {
        const resp = await fetch(
          `https://api.polygon.io/v2/aggs/grouped/locale/us/market/stocks/${date}?adjusted=true&include_otc=true&apiKey=${polyKey}`,
        );
        if (!resp.ok) {
          out[date] = -resp.status;
          await sleep(POLY_GAP_MS);
          continue;
        }
        const data = await resp.json();
        const closes: Record<string, number> = {};
        const volumes: Record<string, number> = {};
        for (const bar of data?.results ?? []) {
          if (bar?.T && keep.has(bar.T) && Number(bar.c) > 0) {
            closes[bar.T] = Number(bar.c);
            if (Number(bar.v) > 0) volumes[bar.T] = Number(bar.v);
          }
        }
        const { error: e1 } = await service.from("market_daily").upsert({ trade_date: date, closes, volumes });
        if (e1) throw new Error(e1.message);
        await upsertBasketBars(service, basketSet, date, data?.results ?? []);
        const rows = Object.entries(closes).map(([ticker, close]) => ({
          trade_date: date,
          ticker,
          close,
          volume: volumes[ticker] ?? null,
        }));
        for (let i = 0; i < rows.length; i += 1000) {
          const { error } = await service.from("market_closes").upsert(rows.slice(i, i + 1000));
          if (error) throw new Error(error.message);
        }
        out[date] = rows.length;
        await sleep(POLY_GAP_MS);
      }
      return json({ refetched: out });
    }
    if (action === "grouped-test") {
      // Diagnostic: what would 股票總數 read for this date under the current
      // universe membership? Nothing is stored.
      const date = String(body?.date ?? "");
      const resp = await fetch(
        `https://api.polygon.io/v2/aggs/grouped/locale/us/market/stocks/${date}?adjusted=true&include_otc=true&apiKey=${polyKey}`,
      );
      if (!resp.ok) return json({ error: `grouped HTTP ${resp.status}` }, 500);
      const data = await resp.json();
      const universeRows = await readAll<{ ticker: string }>((from, to) =>
        service.from("market_universe").select("ticker").order("ticker", { ascending: true }).range(from, to),
      );
      const members = new Set(universeRows.map((r) => r.ticker));
      let total = 0;
      let inUniverse = 0;
      for (const bar of data?.results ?? []) {
        if (bar?.T && Number(bar.c) > 0) {
          total += 1;
          if (members.has(bar.T)) inUniverse += 1;
        }
      }
      return json({ date, totalBars: total, inUniverse, membership: members.size });
    }
    if (action === "spx") {
      const stored = await fetchSpx(service, String(body?.range ?? "1y"));
      const { data: computed, error } = await service.rpc("compute_market_breadth");
      if (error) throw new Error(error.message);
      return json({ stored, computed });
    }
    if (action === "fetch") {
      const result = await fetchMissingDays(service, polyKey, Math.min(Number(body?.max ?? 5), 8));
      return json(result);
    }
    if (action === "basket-ticker-backfill") {
      // History for newly added basket tickers: one per-ticker aggregates
      // call covers the whole 18-month window.
      const tickers: string[] = Array.isArray(body?.tickers) ? body.tickers.slice(0, 10) : [];
      const from = isoDay(Date.now() - 560 * dayMs);
      const to = isoDay(Date.now());
      const results: Record<string, number> = {};
      for (const ticker of tickers) {
        const resp = await fetch(
          `https://api.polygon.io/v2/aggs/ticker/${encodeURIComponent(ticker)}/range/1/day/${from}/${to}?adjusted=true&limit=50000&apiKey=${polyKey}`,
        );
        if (!resp.ok) {
          results[ticker] = -resp.status;
          await sleep(POLY_GAP_MS);
          continue;
        }
        const data = await resp.json();
        const bars = (data?.results ?? [])
          .filter((b: { c?: number }) => Number(b.c) > 0)
          .map((b: { t: number; o: number; h: number; l: number; c: number }) => ({
            ticker,
            trade_date: isoDay(Number(b.t)),
            o: Number(b.o), h: Number(b.h), l: Number(b.l), c: Number(b.c),
          }));
        for (let i = 0; i < bars.length; i += 1000) {
          const { error } = await service.from("basket_bars").upsert(bars.slice(i, i + 1000));
          if (error) throw new Error(error.message);
        }
        results[ticker] = bars.length;
        await sleep(POLY_GAP_MS);
      }
      return json({ results });
    }
    if (action === "basket-backfill") {
      const max = Math.min(Number(body?.max ?? 8), 10);
      const wanted = calendarWeekdays(560);
      const { data: dates, error: dErr } = await service.rpc("basket_bar_dates");
      if (dErr) throw new Error(dErr.message);
      const have = new Set((dates ?? []).map((d: string) => String(d).slice(0, 10)));
      const missing = wanted.filter((d) => !have.has(d));
      const basketSet = await loadBasketTickers(service);
      let fetched = 0;
      for (const date of missing.slice(0, max)) {
        const resp = await fetch(
          `https://api.polygon.io/v2/aggs/grouped/locale/us/market/stocks/${date}?adjusted=true&apiKey=${polyKey}`,
        );
        if (resp.status === 429) {
          await sleep(POLY_GAP_MS);
          continue;
        }
        if (!resp.ok) throw new Error(`polygon grouped HTTP ${resp.status} for ${date}`);
        const data = await resp.json();
        const stored = await upsertBasketBars(service, basketSet, date, data?.results ?? []);
        if (stored === 0) {
          // Holiday: park a marker row so this date stops looking missing.
          await service.from("basket_bars").upsert({ ticker: "_HOLIDAY_", trade_date: date, o: 0.0001, h: 0.0001, l: 0.0001, c: 0.0001 });
        }
        fetched += 1;
        await sleep(POLY_GAP_MS);
      }
      return json({ fetched, remaining: Math.max(0, missing.length - fetched) });
    }
    if (action === "compute") {
      const { data: unpacked, error: e1 } = await service.rpc("refresh_market_closes");
      if (e1) throw new Error(e1.message);
      const { data: computed, error: e2 } = await service.rpc("compute_market_breadth");
      if (e2) throw new Error(e2.message);
      return json({ unpacked, computed });
    }
    if (action === "daily") {
      // Weekly-ish universe refresh piggybacks on the daily run (Mondays).
      if (new Date().getUTCDay() === 1) await refreshUniverse(service, polyKey);
      const fetched = await fetchMissingDays(service, polyKey, 5);
      // Index close rides along on every probe; a Yahoo hiccup must never
      // sink the breadth run itself.
      try {
        await fetchSpx(service);
      } catch (e) {
        console.error("spx fetch failed:", e);
      }
      let computed: number | null = null;
      if (fetched.fetched > 0) {
        const { error: e1 } = await service.rpc("refresh_market_closes");
        if (e1) throw new Error(e1.message);
        const { data: c, error: e2 } = await service.rpc("compute_market_breadth");
        if (e2) throw new Error(e2.message);
        computed = c;
      }
      await service.from("market_fetch_log").insert({
        fetched: fetched.fetched,
        not_ready: fetched.notReady ?? 0,
        computed,
      });
      return json({ ...fetched, computed });
    }
    return json({ error: `Unknown action: ${action}`, code: "bad_request" }, 400);
  } catch (e) {
    console.error("market-breadth error:", e);
    return json({ error: e instanceof Error ? e.message : "internal", code: "internal" }, 500);
  }
});
