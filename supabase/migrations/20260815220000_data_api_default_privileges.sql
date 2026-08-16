-- Make Data API exposure opt-in for objects created from now on.
--
-- Today `public` auto-grants everything to anon/authenticated/service_role, so a
-- new table is reachable through PostgREST the moment it lands — even if RLS was
-- forgotten. This flips that default.
--
-- It changes NOTHING about existing objects: `alter default privileges` only
-- applies to objects created after it runs. All 16 existing public tables keep
-- their current ACLs, and all 16 already have RLS enabled.
--
-- ===========================================================================
-- READ THIS BEFORE ADDING A TABLE
-- ===========================================================================
-- After this migration the house style used by all 23 existing migrations —
-- `create table` + `enable row level security` + `create policy` — ships a table
-- NOTHING CAN READ. The policies become dead letters, because the table-level
-- GRANT is the gate that runs first. supabase-js returns
-- `PGRST205 "Could not find the table ... in the schema cache"` (404), not a
-- permissions error, so it does not look like a privilege problem.
--
-- This repo has no CI, so the first place a missing grant surfaces is a live
-- user's browser. Every new table in `public` now needs, in the same migration:
--
--   grant select, insert, update, delete on table public.<t> to authenticated;
--   grant select, insert, update, delete on table public.<t> to service_role;
--                                        -- market-breadth / ib-flex-sync need this
--   grant usage, select on sequence public.<t>_id_seq to authenticated;
--                                        -- BIGSERIAL only
--
-- Prefer `generated always as identity` or a uuid PK — identity columns skip the
-- sequence ACL entirely, so they need no sequence grant.
--
-- Server-only tables (the market data set: basket_bars, basket_tickers,
-- market_closes, market_daily, market_fetch_log, market_universe) need only the
-- service_role grant. The basket-report Lambda connects as `postgres` over a
-- direct connection and is unaffected either way.

-- ===========================================================================
-- Part A — tables, views, materialized views and sequences
-- ===========================================================================
-- `revoke all`, not the narrower `revoke select, insert, update, delete` from the
-- Supabase docs. The narrow form leaves anon and authenticated holding
-- TRUNCATE + REFERENCES + TRIGGER + MAINTAIN (`Dxtm`), and TRUNCATE is NOT
-- subject to RLS. PostgREST never emits TRUNCATE, so this is defence in depth
-- rather than a live hole — but there is no reason to leave it. `revoke all` is
-- also version-agnostic, since MAINTAIN is PG17-only.
--
-- service_role is revoked too: `rolbypassrls` bypasses POLICIES, not GRANTS, so
-- keeping new tables ungranted is the one thing that still limits the blast
-- radius of a leaked secret key. Functions that need a new table say so in that
-- table's own migration.

alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated, service_role;

alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated, service_role;

-- ===========================================================================
-- Part B — functions: this does LESS than it looks like it does
-- ===========================================================================
-- ⚠️ There is NO settings-level way to make RPCs opt-in. Verified twice on hosted
-- PostgreSQL 17.6: the catalog records the revoke, but the very next function
-- created still comes out with `=X` in proacl — Postgres merges `acldefault()`,
-- which always contains EXECUTE for PUBLIC, into every new object at creation
-- time. So `has_function_privilege('anon', fn, 'execute')` stays TRUE regardless,
-- and revoking from anon/authenticated alone is useless because PUBLIC still
-- covers them.
--
-- EVERY new SECURITY DEFINER function must carry its own pair:
--
--   revoke all on function public.<fn>(<argtypes>) from public, anon, authenticated;
--   grant execute on function public.<fn>(<argtypes>) to <only the calling role>;
--
-- `get_advisors(security)` is the detector — see the
-- `anon_security_definer_function_executable` lint.

alter default privileges for role postgres in schema public
  revoke all on functions from anon, authenticated, service_role;

-- ===========================================================================
-- Post-condition guard
-- ===========================================================================
do $guard$
declare
  v_bad text;
begin
  select string_agg(format('%s => %s', d.defaclobjtype, d.defaclacl::text), '; ')
    into v_bad
  from pg_default_acl d
  join pg_namespace n on n.oid = d.defaclnamespace
  where n.nspname = 'public'
    and d.defaclrole = 'postgres'::regrole
    and d.defaclacl::text ~ '(anon|authenticated|service_role)=';

  if v_bad is not null then
    raise exception
      'data_api_default_privileges: unexpected end state, anon/authenticated/service_role still present in default ACL -> %',
      v_bad;
  end if;
end
$guard$;

-- NOTE: schema public also carries a parallel set of default-ACL rows owned by
-- `supabase_admin` which still grant anon and authenticated everything.
-- `postgres` cannot change them (42501 permission denied to change default
-- privileges), so anything supabase_admin creates in public is out of scope.
-- Every application object in this project is created by postgres.
