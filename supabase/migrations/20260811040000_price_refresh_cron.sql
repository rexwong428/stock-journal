-- Daily price refresh + NAV snapshot, scheduled server-side.
-- Runs Mon–Sat at 21:30 UTC: after the US close in summer (20:00 UTC) and
-- winter (21:00 UTC) alike; Saturday run captures Friday stragglers.
--
-- The service-role key is NOT in this file: it must be stored once in Vault
-- (never in git) as 'edge_service_key' —
--   select vault.create_secret('<service-role-key>', 'edge_service_key');
-- The job no-ops with a clear notice until that secret exists.

create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function public.invoke_refresh_prices()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_key text;
begin
  select decrypted_secret into v_key
  from vault.decrypted_secrets
  where name = 'edge_service_key'
  limit 1;

  if v_key is null then
    raise notice 'invoke_refresh_prices: vault secret edge_service_key missing — skipping';
    return;
  end if;

  perform net.http_post(
    url := 'https://smzpnariieghorlkiyhf.supabase.co/functions/v1/refresh-prices',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_key
    ),
    body := '{"source":"cron"}'::jsonb,
    timeout_milliseconds := 120000
  );
end;
$$;

-- Function runs only via cron; keep it away from API roles.
revoke execute on function public.invoke_refresh_prices() from public, anon, authenticated;

select cron.schedule(
  'refresh-prices-daily',
  '30 21 * * 1-6',
  $$select public.invoke_refresh_prices()$$
);
