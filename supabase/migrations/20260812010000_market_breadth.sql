-- Market breadth (分析 page): Stockbee-Market-Monitor-style indicators
-- computed daily from Polygon's grouped-daily bars (whole US market, 1 call).
--
-- market_daily stores one jsonb {ticker: close} map per trading day (~200KB),
-- kept ~1 year; market_breadth holds the computed indicator row per day.

create table public.market_daily (
  trade_date date primary key,
  closes jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.market_daily enable row level security;
-- Service-role only: raw close maps are an implementation detail.

create table public.market_universe (
  ticker text primary key,
  refreshed_at timestamptz not null default now()
);
alter table public.market_universe enable row level security;
-- Service-role only.

create table public.market_breadth (
  trade_date date primary key,
  universe int not null,
  up4 int not null,
  down4 int not null,
  ratio5 numeric,
  ratio10 numeric,
  up25q int, down25q int,
  up25m int, down25m int,
  up50m int, down50m int,
  up13_34 int, down13_34 int,
  up20_5 int, down20_5 int,
  t2108 numeric,
  spx numeric,
  created_at timestamptz not null default now()
);
alter table public.market_breadth enable row level security;

create policy "market_breadth_read" on public.market_breadth
  for select to authenticated using (true);
