-- Scale-out support: exits can happen in tranches. exit_legs mirrors
-- entry_legs [{date, price, qty}, …]. A fully exited trade closes with the
-- weighted-average exit as before; a partially exited trade stays open with
-- pnl carrying the realized (gross) portion and the remainder still marked
-- to market.
alter table public.trades add column exit_legs jsonb;
