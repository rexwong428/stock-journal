-- Pyramiding support: a manual trade can carry multiple entry tranches.
-- entry_legs holds the individual adds [{date, price, qty}, …]; the row's
-- entry_price/quantity stay the weighted average / total so every existing
-- calculation (risk, P/L, stats) keeps working unchanged.
alter table public.trades add column entry_legs jsonb;
