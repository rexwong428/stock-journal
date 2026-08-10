-- Market-value NAV infrastructure: a global EOD price cache (written by the
-- refresh-prices edge function) and per-user daily NAV snapshots, so the NAV
-- charts can reflect daily open-position fluctuation (mark-to-market) instead
-- of cost basis only.

create table public.symbol_prices (
  symbol text primary key,
  price numeric not null check (price > 0),
  price_date date not null,
  source text not null default 'finnhub',
  updated_at timestamptz not null default now()
);
alter table public.symbol_prices enable row level security;

-- Prices are public market data: any signed-in user may read; only the
-- service role (edge function) writes.
create policy "symbol_prices_read" on public.symbol_prices
  for select to authenticated using (true);

create table public.nav_snapshots (
  user_id uuid not null references auth.users (id) on delete cascade,
  snapshot_date date not null,
  nav numeric not null,
  cash numeric not null,
  equity_market numeric not null,
  unrealized numeric not null,
  realized_cum numeric not null,
  created_at timestamptz not null default now(),
  primary key (user_id, snapshot_date)
);
alter table public.nav_snapshots enable row level security;

create policy "nav_snapshots_select_own" on public.nav_snapshots
  for select using (auth.uid() = user_id);
