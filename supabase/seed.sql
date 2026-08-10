-- Local-dev seed. Cloud invite codes are inserted by hand in the SQL editor.
insert into public.invite_codes (code, max_uses)
values ('FRIENDS-2026', 100)
on conflict (code) do nothing;
