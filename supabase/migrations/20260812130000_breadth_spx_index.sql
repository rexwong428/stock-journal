-- The S&P column becomes the real S&P 500 index close: the edge function now
-- stores Yahoo's ^GSPC in market_closes (the caret keeps it clear of NYSE:SPX,
-- a real stock), so the sheet-facing number matches Rex's original (7,7xx)
-- instead of the SPY ETF price (77x). ^GSPC is absent from market_universe,
-- so the indicator math never sees it. No universe-column change here: the
-- Worden-style ~6.5k count comes from the widened membership (OTC ADRs) in
-- the edge function, under the existing traded-members-per-day semantics.

create or replace function public.compute_market_breadth_impl(
  p_min_price numeric default 1,
  p_min_avg_vol numeric default 100000
)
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
      count(c.close) over (w rows between 39 preceding and current row) as n40,
      avg(c.volume) over (w rows between 19 preceding and current row) as avgvol20
    from market_closes c
    where c.ticker <> 'SPY'
      and exists (select 1 from market_universe u where u.ticker = c.ticker)
    window w as (partition by c.ticker order by c.trade_date)
  ),
  daily as (
    select trade_date,
      count(*) as universe,
      count(*) filter (where liquid and c1  > 0 and close / c1  >= 1.04) as up4,
      count(*) filter (where liquid and c1  > 0 and close / c1  <= 0.96) as down4,
      count(*) filter (where liquid and c63 > 0 and close / c63 >= 1.25) as up25q,
      count(*) filter (where liquid and c63 > 0 and close / c63 <= 0.75) as down25q,
      count(*) filter (where liquid and c21 > 0 and close / c21 >= 1.25) as up25m,
      count(*) filter (where liquid and c21 > 0 and close / c21 <= 0.75) as down25m,
      count(*) filter (where liquid and c21 > 0 and close / c21 >= 1.50) as up50m,
      count(*) filter (where liquid and c21 > 0 and close / c21 <= 0.50) as down50m,
      count(*) filter (where liquid and c34 > 0 and close / c34 >= 1.13) as up13_34,
      count(*) filter (where liquid and c34 > 0 and close / c34 <= 0.87) as down13_34,
      count(*) filter (where liquid and c5  > 0 and close / c5  >= 1.20) as up20_5,
      count(*) filter (where liquid and c5  > 0 and close / c5  <= 0.80) as down20_5,
      count(*) filter (where liquid and n40 = 40 and close > ma40) as above40,
      count(*) filter (where liquid and n40 = 40) as counted40
    from (
      select base.*,
        (close >= p_min_price and coalesce(avgvol20, 0) >= p_min_avg_vol) as liquid
      from base
    ) b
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
  left join market_closes s on s.ticker = '^GSPC' and s.trade_date = r.trade_date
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

revoke execute on function public.compute_market_breadth_impl(numeric, numeric) from public, anon, authenticated;
