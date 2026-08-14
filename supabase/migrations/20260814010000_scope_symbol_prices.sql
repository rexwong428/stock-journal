-- symbol_prices was readable in full by every signed-in user
-- (`symbol_prices_read` used `using (true)`). The cache only ever holds
-- symbols with open positions, so its key list *is* the set of tickers people
-- hold — reading it told you exactly what everyone owns. Scope each row to
-- users who actually hold that instrument.

-- Mirrors tradeQuoteKey() in src/lib/quotes.ts and its twin in
-- supabase/functions/refresh-prices/index.ts: stocks and ETFs quote under the
-- plain ticker, options under their OCC contract id
-- (UNDERLYING + YYMMDD + C/P + strike*1000 zero-padded to 8).
-- Keep all three in step.
create or replace function public.user_holds_quote_key(p_key text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.trades t
    where t.user_id = auth.uid()
      and (
        (t.asset_class in ('stock', 'etf') and t.symbol = p_key)
        or (
          t.asset_class = 'option'
          and t.option_expiry is not null
          and t.option_strike is not null
          and t.option_right is not null
          and upper(t.symbol)
              || to_char(t.option_expiry, 'YYMMDD')
              || t.option_right
              || lpad(round(t.option_strike * 1000)::bigint::text, 8, '0') = p_key
        )
      )
  );
$$;

revoke execute on function public.user_holds_quote_key(text) from public, anon;
grant execute on function public.user_holds_quote_key(text) to authenticated;

drop policy if exists "symbol_prices_read" on public.symbol_prices;
drop policy if exists "symbol_prices_read_own" on public.symbol_prices;
create policy "symbol_prices_read_own" on public.symbol_prices
  for select to authenticated
  using (public.user_holds_quote_key(symbol));
