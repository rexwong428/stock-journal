-- Hourly morning probes (HKT 5–10am) to discover empirically when Polygon's
-- EOD grouped data becomes available, plus a log to read the answer from.
-- Once a few days of log show the earliest reliable hour, the schedule can be
-- tightened back down.

create table public.market_fetch_log (
  id bigint generated always as identity primary key,
  run_at timestamptz not null default now(),
  fetched int not null,
  not_ready int not null default 0,
  computed int
);
alter table public.market_fetch_log enable row level security;
-- Service-role only.

select cron.unschedule('market-breadth-daily');

-- HKT 5/6/7am = UTC 21/22/23 the previous calendar day (Mon–Fri covers the
-- Mon–Fri US sessions); HKT 8/9/10am = UTC 0/1/2 (Tue–Sat).
select cron.schedule(
  'market-breadth-probe-pm',
  '0 21-23 * * 1-5',
  $$select public.invoke_market_breadth()$$
);
select cron.schedule(
  'market-breadth-probe-am',
  '0 0-2 * * 2-6',
  $$select public.invoke_market_breadth()$$
);
