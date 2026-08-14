-- 分析 (Analysis) is private research — the market-breadth table plus the
-- basket PDF and RRG images. Both were readable by anyone holding a session:
-- market_breadth_read was `using (true)` and the reports-bucket policy checked
-- only bucket_id. Registration is open (20260812140000_open_signup.sql), so
-- "anyone with a session" means anyone who signs up. Gate both on a per-user
-- flag instead.
--
-- Who holds the flag is deliberately NOT in this file: the repo is public, so
-- naming accounts here would publish them. Grant by hand against the target
-- database:
--   update public.profiles set is_analyst = true where id = '<user-uuid>';

alter table public.profiles
  add column if not exists is_analyst boolean not null default false;

-- The flag must not be self-grantable. Supabase grants UPDATE on profiles at
-- the TABLE level, so a newly added column is writable by every client by
-- default and profiles_update_own would happily let a user promote themselves.
-- Re-grant column by column, leaving out is_analyst (and id/timestamps, which
-- clients have no business writing either).
revoke update on table public.profiles from anon, authenticated;
grant update (display_name, language, base_currency, capital, risk_pct)
  on table public.profiles to anon, authenticated;

-- Reads only the caller's own flag, so exposing it leaks nothing. Security
-- definer keeps the check correct however profiles' own policies evolve, and
-- avoids re-entering RLS from inside another table's policy.
create or replace function public.current_user_is_analyst()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select p.is_analyst from public.profiles p where p.id = auth.uid()), false);
$$;

revoke execute on function public.current_user_is_analyst() from public, anon;
grant execute on function public.current_user_is_analyst() to authenticated;

-- Market breadth (分析 page table + regime cards).
drop policy if exists "market_breadth_read" on public.market_breadth;
create policy "market_breadth_read" on public.market_breadth
  for select to authenticated
  using (public.current_user_is_analyst());

-- Basket PDFs (basket/) and RRG images (basket-rrg/) in the reports bucket.
-- Listing and createSignedUrl both run as the caller, so this policy is what
-- actually gates them; the Lambda writes with the service role, which bypasses
-- RLS and is unaffected.
drop policy if exists "reports_read_authenticated" on storage.objects;
drop policy if exists "reports_read_analyst" on storage.objects;
create policy "reports_read_analyst" on storage.objects
  for select to authenticated
  using (bucket_id = 'reports' and public.current_user_is_analyst());

-- symbol_prices stays readable by every signed-in user on purpose: it is
-- generic quote data that each user's own dashboard needs to mark their own
-- positions to market, not research output.
