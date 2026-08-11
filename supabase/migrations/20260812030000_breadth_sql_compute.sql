-- Breadth computation moves into Postgres: the free-tier edge runtime hit
-- WORKER_RESOURCE_LIMIT parsing/aggregating full-market data, and the DB has
-- no per-request CPU cap. market_daily stays the raw ingest buffer; these
-- functions unpack it into market_closes and window-aggregate the indicators.

create table public.market_closes (
  trade_date date not null,
  ticker text not null,
  close numeric not null,
  primary key (trade_date, ticker)
);
create index market_closes_ticker_date on public.market_closes (ticker, trade_date);
alter table public.market_closes enable row level security;
-- Service-role only.

-- Unpack any market_daily days not yet in market_closes (universe + SPY only).
create or replace function public.refresh_market_closes()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  insert into market_closes (trade_date, ticker, close)
  select d.trade_date, e.key, (e.value)::numeric
  from market_daily d
  cross join lateral jsonb_each_text(d.closes) e
  where jsonb_typeof(d.closes) = 'object'
    and d.trade_date not in (select distinct trade_date from market_closes)
    and (e.key = 'SPY' or exists (select 1 from market_universe u where u.ticker = e.key))
    and (e.value)::numeric > 0
  on conflict do nothing;
  get diagnostics v_count = row_count;

  -- Cap history: keep ~1 year of unpacked closes.
  delete from market_closes where trade_date < current_date - interval '400 days';
  delete from market_daily where trade_date < current_date - interval '400 days';
  return v_count;
end;
$$;

-- Recompute the full breadth table from market_closes (idempotent upsert).
create or replace function public.compute_market_breadth()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  with base as (
    select c.trade_date, c.close,
      lag(c.close, 1)  over w as c1,
      lag(c.close, 5)  over w as c5,
      lag(c.close, 21) over w as c21,
      lag(c.close, 34) over w as c34,
      lag(c.close, 63) over w as c63,
      avg(c.close)  over (w rows between 39 preceding and current row) as ma40,
      count(c.close) over (w rows between 39 preceding and current row) as n40
    from market_closes c
    where c.ticker <> 'SPY'
      and exists (select 1 from market_universe u where u.ticker = c.ticker)
    window w as (partition by c.ticker order by c.trade_date)
  ),
  daily as (
    select trade_date,
      count(*) as universe,
      count(*) filter (where c1  > 0 and close / c1  >= 1.04) as up4,
      count(*) filter (where c1  > 0 and close / c1  <= 0.96) as down4,
      count(*) filter (where c63 > 0 and close / c63 >= 1.25) as up25q,
      count(*) filter (where c63 > 0 and close / c63 <= 0.75) as down25q,
      count(*) filter (where c21 > 0 and close / c21 >= 1.25) as up25m,
      count(*) filter (where c21 > 0 and close / c21 <= 0.75) as down25m,
      count(*) filter (where c21 > 0 and close / c21 >= 1.50) as up50m,
      count(*) filter (where c21 > 0 and close / c21 <= 0.50) as down50m,
      count(*) filter (where c34 > 0 and close / c34 >= 1.13) as up13_34,
      count(*) filter (where c34 > 0 and close / c34 <= 0.87) as down13_34,
      count(*) filter (where c5  > 0 and close / c5  >= 1.20) as up20_5,
      count(*) filter (where c5  > 0 and close / c5  <= 0.80) as down20_5,
      count(*) filter (where n40 = 40 and close > ma40) as above40,
      count(*) filter (where n40 = 40) as counted40
    from base
    where trade_date > (select min(trade_date) from market_closes)
    group by trade_date
  ),
  ranked as (
    select d.*,
      row_number() over (order by trade_date) as rn,
      sum(up4)   over (order by trade_date rows between 4 preceding and current row) as up4_5,
      sum(down4) over (order by trade_date rows between 4 preceding and current row) as down4_5,
      sum(up4)   over (order by trade_date rows between 9 preceding and current row) as up4_10,
      sum(down4) over (order by trade_date rows between 9 preceding and current row) as down4_10
    from daily d
  )
  insert into market_breadth (
    trade_date, universe, up4, down4, ratio5, ratio10,
    up25q, down25q, up25m, down25m, up50m, down50m,
    up13_34, down13_34, up20_5, down20_5, t2108, spx
  )
  select r.trade_date, r.universe, r.up4, r.down4,
    case when rn >= 5  then round(r.up4_5::numeric  / nullif(r.down4_5, 0), 2) end,
    case when rn >= 10 then round(r.up4_10::numeric / nullif(r.down4_10, 0), 2) end,
    case when rn > 63 then r.up25q end,   case when rn > 63 then r.down25q end,
    case when rn > 21 then r.up25m end,   case when rn > 21 then r.down25m end,
    case when rn > 21 then r.up50m end,   case when rn > 21 then r.down50m end,
    case when rn > 34 then r.up13_34 end, case when rn > 34 then r.down13_34 end,
    case when rn > 5  then r.up20_5 end,  case when rn > 5  then r.down20_5 end,
    case when rn > 39 then round(100.0 * r.above40 / nullif(r.counted40, 0), 2) end,
    s.close
  from ranked r
  left join market_closes s on s.ticker = 'SPY' and s.trade_date = r.trade_date
  on conflict (trade_date) do update set
    universe = excluded.universe,
    up4 = excluded.up4, down4 = excluded.down4,
    ratio5 = excluded.ratio5, ratio10 = excluded.ratio10,
    up25q = excluded.up25q, down25q = excluded.down25q,
    up25m = excluded.up25m, down25m = excluded.down25m,
    up50m = excluded.up50m, down50m = excluded.down50m,
    up13_34 = excluded.up13_34, down13_34 = excluded.down13_34,
    up20_5 = excluded.up20_5, down20_5 = excluded.down20_5,
    t2108 = excluded.t2108, spx = excluded.spx;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke execute on function public.refresh_market_closes() from public, anon, authenticated;
revoke execute on function public.compute_market_breadth() from public, anon, authenticated;
