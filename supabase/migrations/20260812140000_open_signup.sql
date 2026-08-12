-- Open registration: the invite-code gate is retired. handle_new_user now
-- just provisions the profile; invite_codes and check_invite_code stay in
-- place (harmless, and the gate can be restored by reverting this function).

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, new.raw_user_meta_data ->> 'display_name');
  return new;
end;
$$;
