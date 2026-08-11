-- The breadth unpack/compute RPCs exceed the default 8s API statement
-- timeout (they window-aggregate ~1M rows). Give the service role — used
-- only by our edge functions and pg_cron jobs — a 300s budget.
-- (Pooled PostgREST connections pick this up as they recycle.)
alter role service_role set statement_timeout = '300s';

-- Breadth cron moves to 02:10 UTC Tue–Sat: by then Polygon's EOD grouped
-- data for the just-closed US session is final, so rows land the same
-- market day (Hong Kong mid-morning) instead of one day late.
select cron.unschedule('market-breadth-daily');
select cron.schedule(
  'market-breadth-daily',
  '10 2 * * 2-6',
  $$select public.invoke_market_breadth()$$
);
