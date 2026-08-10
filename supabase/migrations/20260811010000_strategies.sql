-- User-managed strategy list: powers the Strategy tab (per-strategy stats +
-- notes) and the trade form's strategy dropdown. Trades keep referencing the
-- strategy by NAME (text) — renames cascade in app code, deletes leave the
-- text on old trades as a legacy label.
create table public.strategies (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, name)
);
alter table public.strategies enable row level security;

create policy "strategies_select_own" on public.strategies
  for select using (auth.uid() = user_id);
create policy "strategies_insert_own" on public.strategies
  for insert with check (auth.uid() = user_id);
create policy "strategies_update_own" on public.strategies
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "strategies_delete_own" on public.strategies
  for delete using (auth.uid() = user_id);

create trigger strategies_set_updated_at
  before update on public.strategies
  for each row execute function public.set_updated_at();

-- Backfill: every strategy name already used on a trade becomes a row.
insert into public.strategies (user_id, name)
select distinct user_id, strategy
from public.trades
where strategy is not null and strategy <> ''
on conflict (user_id, name) do nothing;
