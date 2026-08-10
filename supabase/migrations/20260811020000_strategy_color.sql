-- Card colour for the Strategy tab (same idea as EliteJournal's strategies.color).
alter table public.strategies
  add column color text not null default '#6366f1';
