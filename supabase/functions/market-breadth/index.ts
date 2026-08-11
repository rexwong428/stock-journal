// market-breadth: whole-market daily closes from Polygon's grouped-daily
// endpoint → Stockbee-style breadth indicators (分析 page).
//
// Actions:
//   {action:"universe"}          refresh the common-stock ticker set (weekly)
//   {action:"fetch", max?:20}    pull up to `max` missing trading days
//   {action:"compute"}           recompute all breadth rows from stored days
//   {action:"daily"}             cron entry: fetch stragglers + compute
//
// Polygon free tier: 5 req/min → every remote call is followed by a 13s sleep.

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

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

async function refreshUniverse(service: SupabaseClient, polyKey: string) {
  // Worden-style universe: US common stocks + ADR commons.
  const tickers: string[] = [];
  for (const type of ["CS", "ADRC"]) {
    let url =
      `https://api.polygon.io/v3/reference/tickers?market=stocks&type=${type}&active=true&limit=1000&apiKey=${polyKey}`;
    for (let page = 0; page < 12 && url; page++) {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error(`polygon tickers HTTP ${resp.status}`);
      const data = await resp.json();
      for (const r of data?.results ?? []) if (r?.ticker) tickers.push(r.ticker);
      url = data?.next_url ? `${data.next_url}&apiKey=${polyKey}` : "";
      await sleep(POLY_GAP_MS);
    }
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
  let fetched = 0;
  let notReady = 0;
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
    const closes: Record<string, number> = {};
    const volumes: Record<string, number> = {};
    for (const bar of data?.results ?? []) {
      if (bar?.T && Number(bar.c) > 0) {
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
    const polyKey = Deno.env.get("POLYGON_API_KEY");
    if (!polyKey) return json({ error: "POLYGON_API_KEY not configured", code: "config" }, 500);

    const body = await req.json().catch(() => ({}));
    const action = (body?.action as string) ?? "daily";

    if (action === "universe") {
      const count = await refreshUniverse(service, polyKey);
      return json({ universe: count });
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
