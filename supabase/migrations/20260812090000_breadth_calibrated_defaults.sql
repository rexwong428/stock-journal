-- Calibrated liquidity-filter defaults: price ≥ $3, 20-day avg volume ≥ 200k.
-- Chosen by grid-searching against three known rows of Rex's TC2000 sheet
-- (2026-08-05/06/07); lowest aggregate error among tested combinations.
-- Exact TC2000 replication isn't possible without its scan definition —
-- counts land within ~5-25% of the sheet with matching direction/shape.
alter function public.compute_market_breadth(numeric, numeric)
  rename to compute_market_breadth_impl;

create or replace function public.compute_market_breadth(
  p_min_price numeric default 3,
  p_min_avg_vol numeric default 200000
)
returns integer
language sql
security definer
set search_path = public
as $$
  select public.compute_market_breadth_impl(p_min_price, p_min_avg_vol);
$$;

revoke execute on function public.compute_market_breadth(numeric, numeric) from public, anon, authenticated;
revoke execute on function public.compute_market_breadth_impl(numeric, numeric) from public, anon, authenticated;
