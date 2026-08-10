-- Journal-level capital settings for the account overview panel and the 1R
-- position-sizing calculator (mirrors B1/F1/G1 of the original spreadsheet).
alter table public.profiles
  add column capital numeric,
  add column risk_pct numeric not null default 3 check (risk_pct > 0 and risk_pct <= 100);
