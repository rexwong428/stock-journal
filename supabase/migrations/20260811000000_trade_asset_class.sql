-- Asset class per trade + contract multiplier (options: 100 shares/contract,
-- futures: point value) so P/L, risk and cost math stay honest beyond stocks.
alter table public.trades
  add column asset_class text not null default 'stock'
    check (asset_class in ('stock', 'etf', 'option', 'futures', 'forex', 'crypto')),
  add column multiplier numeric not null default 1 check (multiplier > 0);
