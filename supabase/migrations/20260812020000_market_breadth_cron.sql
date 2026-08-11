-- Daily market-breadth run, Tue–Sat 21:50 UTC (after the US close and the
-- price-refresh job). Reuses the vault-stored service key ('edge_service_key');
-- Monday's invocation inside the function also refreshes the ticker universe.

create or replace function public.invoke_market_breadth()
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
    raise notice 'invoke_market_breadth: vault secret edge_service_key missing — skipping';
    return;
  end if;

  perform net.http_post(
    url := 'https://smzpnariieghorlkiyhf.supabase.co/functions/v1/market-breadth',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_key
    ),
    body := '{"action":"daily"}'::jsonb,
    timeout_milliseconds := 380000
  );
end;
$$;

revoke execute on function public.invoke_market_breadth() from public, anon, authenticated;

select cron.schedule(
  'market-breadth-daily',
  '50 21 * * 2-6',
  $$select public.invoke_market_breadth()$$
);
