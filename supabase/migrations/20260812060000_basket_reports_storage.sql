-- Basket report storage + helpers.
-- 'reports' bucket: written by the Lambda (service role), readable by any
-- signed-in user via signed URLs; PDFs live under basket/YYYY-MM-DD.pdf.

insert into storage.buckets (id, name, public)
values ('reports', 'reports', false)
on conflict (id) do nothing;

create policy "reports_read_authenticated" on storage.objects
  for select to authenticated
  using (bucket_id = 'reports');

-- Distinct bar dates without shipping 400k rows to the edge function.
create or replace function public.basket_bar_dates()
returns setof date
language sql
stable
security definer
set search_path = public
as $$
  select distinct trade_date from basket_bars order by trade_date;
$$;
revoke execute on function public.basket_bar_dates() from public, anon, authenticated;
