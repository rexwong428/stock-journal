-- Structured option contract identity so open options can be marked to
-- market: OCC id = symbol + YYMMDD + C/P + strike*1000 (8 digits), matched
-- against CBOE's free delayed chain. Null for non-options.
alter table public.trades
  add column option_expiry date,
  add column option_strike numeric check (option_strike > 0),
  add column option_right text check (option_right in ('C', 'P'));
