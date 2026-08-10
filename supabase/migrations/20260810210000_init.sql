-- Stock Journal v1 schema: invite-gated multi-user, trading accounts,
-- manual + IB-Flex-synced trades.

-- ── Invite codes ────────────────────────────────────────────────────────────
-- Managed by hand (SQL editor / dashboard). No client-facing policies: the
-- table is only touched inside the security-definer signup trigger.
create table public.invite_codes (
  code text primary key,
  max_uses integer not null default 1,
  used_count integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.invite_codes enable row level security;

-- ── Profiles ────────────────────────────────────────────────────────────────
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  language text not null default 'zh-Hant',
  base_currency text not null default 'USD',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- Signup gate: reject the auth.users insert entirely unless the metadata
-- carries a valid invite code with remaining uses.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
  v_ok boolean;
begin
  v_code := new.raw_user_meta_data ->> 'invite_code';
  if v_code is null or v_code = '' then
    raise exception 'invalid_invite_code';
  end if;

  update public.invite_codes
     set used_count = used_count + 1
   where code = v_code
     and used_count < max_uses
  returning true into v_ok;

  if v_ok is not true then
    raise exception 'invalid_invite_code';
  end if;

  insert into public.profiles (id, display_name)
  values (new.id, new.raw_user_meta_data ->> 'display_name');

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Client-side pre-check so signup can show a meaningful error: GoTrue masks
-- trigger exceptions as a generic "Database error saving new user", so the
-- trigger alone cannot tell the user their code was wrong. The trigger above
-- remains the enforcement backstop; this RPC never consumes a use.
create or replace function public.check_invite_code(p_code text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.invite_codes
    where code = p_code and used_count < max_uses
  );
$$;

grant execute on function public.check_invite_code(text) to anon, authenticated;

-- ── updated_at helper ───────────────────────────────────────────────────────
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ── Trading accounts ────────────────────────────────────────────────────────
create table public.trading_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  broker text not null default 'manual' check (broker in ('manual', 'ibkr')),
  base_currency text not null default 'USD',
  starting_capital numeric,
  created_at timestamptz not null default now()
);
alter table public.trading_accounts enable row level security;

create policy "accounts_select_own" on public.trading_accounts
  for select using (auth.uid() = user_id);
create policy "accounts_insert_own" on public.trading_accounts
  for insert with check (auth.uid() = user_id);
create policy "accounts_update_own" on public.trading_accounts
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
-- No client delete policy on purpose: executions cascade (unrecoverable IB
-- fill history) while trades set-null, so account deletion needs a dedicated
-- server-side flow before it is exposed to clients.

-- ── IB Flex connections ─────────────────────────────────────────────────────
-- Written only by the ib-flex-sync edge function (service role): the flex
-- token is AES-GCM-encrypted before it ever reaches the table. Clients may
-- read status fields and delete (disconnect) their own rows.
create table public.ib_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  account_id uuid not null references public.trading_accounts (id) on delete cascade,
  flex_token_encrypted text not null,
  flex_query_id text not null,
  -- 'syncing' doubles as a per-connection lock; the edge function treats a
  -- lock older than 5 minutes (via updated_at) as stale.
  status text not null default 'active' check (status in ('active', 'syncing', 'error', 'expired')),
  last_synced_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (account_id)
);
alter table public.ib_connections enable row level security;

create trigger ib_connections_set_updated_at
  before update on public.ib_connections
  for each row execute function public.set_updated_at();

create policy "ib_connections_select_own" on public.ib_connections
  for select using (auth.uid() = user_id);
create policy "ib_connections_delete_own" on public.ib_connections
  for delete using (auth.uid() = user_id);

-- Column-level privileges: clients may read connection status but never the
-- encrypted token blob (defense in depth — RLS grants the row, these grants
-- decide the columns). Table-level SELECT is revoked, then the safe columns
-- are granted back, so `select *` fails and hooks must name columns.
revoke select on table public.ib_connections from anon, authenticated;
grant select (id, user_id, account_id, flex_query_id, status, last_synced_at, last_error, created_at, updated_at)
  on public.ib_connections to authenticated;
revoke insert, update on table public.ib_connections from anon, authenticated;

-- ── Executions (broker fills) ───────────────────────────────────────────────
create table public.executions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  account_id uuid not null references public.trading_accounts (id) on delete cascade,
  source text not null default 'ib_flex',
  broker_exec_id text not null,
  order_id text,
  symbol text not null,
  asset_class text not null default 'STK',
  currency text not null default 'USD',
  fx_rate numeric not null default 1,
  side text not null check (side in ('BUY', 'SELL')),
  quantity numeric not null check (quantity > 0),
  price numeric not null,
  commission numeric not null default 0,
  fees numeric not null default 0,
  multiplier numeric not null default 1,
  -- IB openCloseIndicator ("O" / "C" / "C;O"): lets the trade builder detect
  -- exits of positions opened before the visible history window.
  open_close text,
  executed_at timestamptz not null,
  raw jsonb,
  created_at timestamptz not null default now(),
  unique (account_id, broker_exec_id)
);
alter table public.executions enable row level security;

create policy "executions_select_own" on public.executions
  for select using (auth.uid() = user_id);
create index executions_account_time_idx on public.executions (account_id, symbol, executed_at);

-- ── Trades (journal rows) ───────────────────────────────────────────────────
create table public.trades (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  account_id uuid references public.trading_accounts (id) on delete set null,
  source text not null default 'manual' check (source in ('manual', 'ib_flex')),
  -- Stable key for synced trades (first execution id of the round trip) so
  -- re-syncs update quantitative fields without clobbering journal fields.
  import_key text,
  symbol text not null,
  direction text not null default 'long' check (direction in ('long', 'short')),
  status text not null default 'open' check (status in ('open', 'closed')),
  strategy text,
  sector text,
  currency text not null default 'USD',
  fx_rate numeric not null default 1,
  entry_date date not null,
  entry_price numeric not null,
  quantity numeric not null,
  initial_stop numeric,
  initial_target numeric,
  trailing_stop numeric,
  exit_date date,
  exit_price numeric,
  commission numeric not null default 0,
  risk_amount numeric,
  pnl numeric,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.trades enable row level security;

-- NULL import_keys never collide (Postgres treats NULLs as distinct), so
-- manual trades are unaffected; synced trades upsert on this pair.
create unique index trades_account_import_key_idx on public.trades (account_id, import_key);
create index trades_user_status_entry_idx on public.trades (user_id, status, entry_date desc);

-- account_id must point at the caller's own account (FK checks bypass RLS,
-- so without this any authenticated user could attach rows to — and probe the
-- existence of — other users' account ids). Clients may only mint manual
-- trades; ib_flex rows come from the service role.
create policy "trades_select_own" on public.trades
  for select using (auth.uid() = user_id);
create policy "trades_insert_own" on public.trades
  for insert with check (
    auth.uid() = user_id
    and source = 'manual'
    and (account_id is null or exists (
      select 1 from public.trading_accounts a
      where a.id = account_id and a.user_id = auth.uid()
    ))
  );
create policy "trades_update_own" on public.trades
  for update using (auth.uid() = user_id) with check (
    auth.uid() = user_id
    and (account_id is null or exists (
      select 1 from public.trading_accounts a
      where a.id = account_id and a.user_id = auth.uid()
    ))
  );
create policy "trades_delete_own" on public.trades
  for delete using (auth.uid() = user_id);

create trigger trades_set_updated_at
  before update on public.trades
  for each row execute function public.set_updated_at();
